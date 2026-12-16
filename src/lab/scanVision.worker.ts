/// <reference lib="webworker" />
// 扫一扫实验页的手势与骨骼：手势模型（握拳拍摄、手部骨骼）常开，身体骨骼只在打开开关时跑。
// 照搬实时试穿 pose worker 的加载方式；关键点只回传给本页，不上传、不保存。
import { FilesetResolver, GestureRecognizer, PoseLandmarker } from '@mediapipe/tasks-vision'

const ORIGIN = self.location.origin
let gesture: GestureRecognizer | undefined, pose: PoseLandmarker | undefined, posePending: Promise<void> | undefined, delegate: 'GPU' | 'CPU' = 'GPU'
let instance = 0
;(self as typeof self & { import: (url: string) => Promise<unknown> }).import = url =>
  import(/* @vite-ignore */ `${url}${url.includes('?') ? '&' : '?'}instance=${++instance}`)

/** 读模型文件；带 name 的会把下载进度报给页面（加载时不让用户干等）。 */
async function bytes(url: string, name?: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} 读取失败（${response.status}）`)
  const total = Number(response.headers.get('content-length')) || 0
  if (!name || !response.body) return new Uint8Array(await response.arrayBuffer())
  const reader = response.body.getReader(), parts: Uint8Array[] = []
  let loaded = 0, last = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value); loaded += value.length
    if (performance.now() - last > 100) { last = performance.now(); self.postMessage({ type: 'PROGRESS', name, loaded, total }) }
  }
  const out = new Uint8Array(loaded); let offset = 0
  for (const part of parts) { out.set(part, offset); offset += part.length }
  self.postMessage({ type: 'PROGRESS', name, loaded, total: loaded })
  return out
}
const fileset = () => FilesetResolver.forVisionTasks(`${ORIGIN}/tryon-pose/wasm`, true)

let gestureBytes: Uint8Array | undefined
async function createGesture(use: 'GPU' | 'CPU') {
  gestureBytes ||= await bytes(`${ORIGIN}/lab-scan/gesture_recognizer.task`, 'gesture')
  self.postMessage({ type: 'STAGE', stage: 'starting' })
  return GestureRecognizer.createFromOptions(await fileset(), { baseOptions: { modelAssetBuffer: gestureBytes, delegate: use }, runningMode: 'VIDEO', numHands: 2 })
}
async function createPose(use: 'GPU' | 'CPU') {
  return PoseLandmarker.createFromOptions(await fileset(), { baseOptions: { modelAssetBuffer: await bytes(`${ORIGIN}/tryon-pose/pose_landmarker_lite.task`), delegate: use }, runningMode: 'VIDEO', numPoses: 1 })
}

self.onmessage = async (event: MessageEvent) => {
  const message = event.data
  try {
    if (message.type === 'INIT') {
      try { gesture = await createGesture('GPU') } catch { delegate = 'CPU'; gesture = await createGesture('CPU') }
      self.postMessage({ type: 'READY', delegate })
    } else if (message.type === 'FRAME') {
      try {
        const started = performance.now(), out: Record<string, unknown> = { type: 'RESULT' }
        if (gesture) {
          const r = gesture.recognizeForVideo(message.bitmap, message.timestamp)
          out.hands = r.landmarks.map((points, i) => ({ points: points.map(p => ({ x: p.x, y: p.y })), gesture: r.gestures[i]?.[0]?.categoryName || 'None', score: r.gestures[i]?.[0]?.score || 0 }))
        }
        if (message.pose) {
          if (!pose && !posePending) posePending = createPose(delegate).then(p => { pose = p }).catch(() => undefined).finally(() => { posePending = undefined })
          if (pose) out.pose = (pose.detectForVideo(message.bitmap, message.timestamp).landmarks[0] || []).map(p => ({ x: p.x, y: p.y, v: p.visibility ?? 1 }))
        }
        out.ms = performance.now() - started
        self.postMessage(out)
      } finally { message.bitmap.close() }
    } else if (message.type === 'CLOSE') { gesture?.close(); pose?.close(); self.close() }
  } catch (cause) { self.postMessage({ type: 'ERROR', message: cause instanceof Error ? cause.message : String(cause) }) }
}
