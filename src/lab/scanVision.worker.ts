/// <reference lib="webworker" />
// 扫一扫实验页的手势与骨骼：手势模型（握拳拍摄、手部骨骼）常开，身体骨骼只在打开开关时跑。
// 照搬实时试穿 pose worker 的加载方式；关键点只回传给本页，不上传、不保存。
import { FilesetResolver, GestureRecognizer, PoseLandmarker } from '@mediapipe/tasks-vision'

const ORIGIN = self.location.origin
let gesture: GestureRecognizer | undefined, pose: PoseLandmarker | undefined, posePending: Promise<void> | undefined, delegate: 'GPU' | 'CPU' = 'GPU'
let instance = 0
;(self as typeof self & { import: (url: string) => Promise<unknown> }).import = url =>
  import(/* @vite-ignore */ `${url}${url.includes('?') ? '&' : '?'}instance=${++instance}`)

async function bytes(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} 读取失败（${response.status}）`)
  return new Uint8Array(await response.arrayBuffer())
}
const fileset = () => FilesetResolver.forVisionTasks(`${ORIGIN}/tryon-pose/wasm`, true)

async function createGesture(use: 'GPU' | 'CPU') {
  return GestureRecognizer.createFromOptions(await fileset(), { baseOptions: { modelAssetBuffer: await bytes(`${ORIGIN}/lab-scan/gesture_recognizer.task`), delegate: use }, runningMode: 'VIDEO', numHands: 2 })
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
