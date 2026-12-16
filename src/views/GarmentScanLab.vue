<script setup lang="ts">
/**
 * 实验页：扫一扫收衣服（/lab/scan，不挂入口）。
 * 镜头里实时框出衣物；握拳、点框或按快门拍下，照片存在本机（scanStore），可预览框和可能的品类，
 * 点「收进衣柜」才逐张交给快速添加（带框，会触发“有框时提前整理”）。模型只在本机演示用，见 scripts/setup-scan.mjs。
 * 设计：server docs/design/2026-12-16-扫一扫收衣服：镜头实时框衣物实验.md
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { useClosetStore } from '../stores/closet'
import { createUuid } from '../domain/id'
import { savePhoto, pumpUploads } from '../services/quickIntake'
import { playSound } from '../services/sound'
import { INPUT, NAMES, Tracker, coverMap, decode, kindLabel, letterbox, pick, toTensor, type Box, type Detection, type Track } from '../lab/garmentDetect'
import { FistTrigger, HAND_LINES, POSE_LINES, candidates, primaryIndex, toHint, type Hand, type ShotGarment } from '../lab/scanShots'
import { deleteShots, loadShots, putShot, type StoredShot } from '../lab/scanStore'
import { SCAN_ASSETS, download, megabytes } from '../lab/scanAssets'

type Shot = Omit<StoredShot, 'status'> & { url: string; status: StoredShot['status'] | 'saving' }

const router = useRouter(), closet = useClosetStore()
const stage = ref<HTMLElement>(), video = ref<HTMLVideoElement>(), overlay = ref<HTMLCanvasElement>()
const status = ref<'loading' | 'ready' | 'error'>('loading'), problem = ref(''), backend = ref(''), inferMs = ref(0), fps = ref(0)
const handState = ref(''), handMs = ref(0), fistProgress = ref(0)
/* 加载时把每一步摆出来，不让人干等：镜头先开，能拍；模型边下边显示进度。 */
type Step = { key: 'camera' | 'runtime' | 'model' | 'gesture' | 'start'; label: string; state: 'wait' | 'load' | 'done' | 'fail'; loaded: number; total: number; note?: string }
const steps = ref<Step[]>([
  { key: 'camera', label: '打开镜头', state: 'load', loaded: 0, total: 0 },
  { key: 'runtime', label: SCAN_ASSETS.runtime.label, state: 'wait', loaded: 0, total: SCAN_ASSETS.runtime.bytes },
  { key: 'model', label: SCAN_ASSETS.model.label, state: 'wait', loaded: 0, total: SCAN_ASSETS.model.bytes },
  { key: 'gesture', label: SCAN_ASSETS.gesture.label, state: 'wait', loaded: 0, total: SCAN_ASSETS.gesture.bytes },
  { key: 'start', label: '启动识别', state: 'wait', loaded: 0, total: 0 },
])
const step = (key: Step['key']) => steps.value.find(s => s.key === key)!
const showLoading = ref(true)
const loadingPercent = computed(() => {
  const files = steps.value.filter(s => s.total), total = files.reduce((n, s) => n + s.total, 0)
  const loaded = files.reduce((n, s) => n + (s.state === 'done' ? s.total : Math.min(s.loaded, s.total)), 0)
  const started = step('start').state === 'done' ? 1 : 0
  return Math.round((loaded / total) * 95 + started * 5)
})
const loadingTitle = computed(() => steps.value.some(s => s.state === 'fail') ? '有一部分没准备好' : steps.value.every(s => s.state === 'done') ? '准备好了' : '正在准备本机识别…')
function stepText(s: Step) {
  if (s.state === 'wait') return '等待'
  if (s.state === 'done') return s.note || '好了'
  if (s.state === 'fail') return s.note || '没成功'
  return s.total && s.loaded ? `${megabytes(s.loaded)} / ${megabytes(s.total)}` : s.note || '进行中'
}
function settleLoading() { if (steps.value.every(s => s.state === 'done')) setTimeout(() => { showLoading.value = false }, 800) }
const facing = ref<'environment' | 'user'>('environment'), mirror = ref(false)
const fistOn = ref(true), skeleton = ref(false), debug = ref(false), menu = ref(false)
const shots = ref<Shot[]>([]), viewing = ref<Shot>(), flash = ref(false), flyer = ref(''), saving = ref(false)
const session = createUuid(), tracker = new Tracker(), fist = new FistTrigger()
let raw: Detection[] = [], hands: Hand[] = [], pose: { x: number; y: number; v: number }[] = []
let stream: MediaStream | undefined, model: any, ort: any, worker: Worker | undefined, handBusy = false, running = false, frame = 0
const prep = document.createElement('canvas'); prep.width = prep.height = INPUT
const prepCtx = prep.getContext('2d', { willReadFrequently: true })!

const info = computed(() => status.value === 'ready'
  ? !model ? '衣物识别加载中' : `衣物 ${backend.value} ${Math.round(inferMs.value)} ms · ${fps.value} 帧/秒${handState.value ? ` · 手势 ${handState.value}${handMs.value ? ` ${Math.round(handMs.value)} ms` : ''}` : ''}`
  : status.value === 'loading' ? '正在打开镜头…' : problem.value)
const pending = computed(() => shots.value.filter(s => s.status === 'ready' || s.status === 'error'))

/* ---------- 模型与镜头 ---------- */
async function loadModel() {
  const runtime = step('runtime'), weights = step('model'), start = step('start')
  runtime.state = weights.state = 'load'
  const [wasm, onnx] = await Promise.all([
    download(SCAN_ASSETS.runtime.url, SCAN_ASSETS.runtime.bytes, (loaded, total) => { runtime.loaded = loaded; runtime.total = total }).then(b => { runtime.state = 'done'; return b }),
    download(SCAN_ASSETS.model.url, SCAN_ASSETS.model.bytes, (loaded, total) => { weights.loaded = loaded; weights.total = total }).then(b => { weights.state = 'done'; return b }),
  ])
  start.state = 'load'; start.note = '载入模型'
  ort = await import('onnxruntime-web/webgpu')
  // 运行库已经带进度下好了，直接交给 onnxruntime，不让它再自己去取（也就不会去 import public 里的 .mjs）。
  ort.env.wasm.wasmBinary = wasm
  ort.env.wasm.wasmPaths = { wasm: SCAN_ASSETS.runtime.url }
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1
  let session: any
  if ('gpu' in navigator) {
    try { start.note = '用显卡（WebGPU）启动'; session = await ort.InferenceSession.create(onnx, { executionProviders: ['webgpu'] }); backend.value = 'WebGPU' } catch { /* 回落到 WASM */ }
  }
  if (!session) { start.note = '用处理器（WASM）启动'; session = await ort.InferenceSession.create(onnx, { executionProviders: ['wasm'] }); backend.value = 'WASM' }
  // 先空跑一帧：第一帧要编译显卡程序，最慢，放在加载阶段而不是让框迟迟不出来。
  start.note = '预热'
  const warm = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * INPUT * INPUT), [1, 3, INPUT, INPUT]) })
  for (const name of session.outputNames) warm[name].dispose?.()
  model = session; start.state = 'done'; start.note = backend.value
  settleLoading()
}

function startHands() {
  try { worker = new Worker(new URL('../lab/scanVision.worker.ts', import.meta.url), { type: 'module' }) } catch { handState.value = '不可用'; return }
  handState.value = '加载中'
  const gesture = step('gesture'); gesture.state = 'load'
  worker.onmessage = (event: MessageEvent) => {
    const m = event.data
    if (m.type === 'PROGRESS') { gesture.loaded = m.loaded; if (m.total) gesture.total = m.total }
    else if (m.type === 'STAGE') { gesture.loaded = 0; gesture.note = '启动中' }
    else if (m.type === 'READY') { handState.value = m.delegate; gesture.state = 'done'; gesture.note = m.delegate === 'GPU' ? '显卡' : '处理器'; settleLoading() }
    else if (m.type === 'RESULT') { hands = m.hands || []; pose = m.pose || []; handMs.value = handMs.value ? handMs.value * 0.8 + m.ms * 0.2 : m.ms; handBusy = false; onHands() }
    else if (m.type === 'ERROR') { handBusy = false; if (handState.value === '加载中') { handState.value = '不可用'; gesture.state = 'fail'; gesture.note = '握拳拍摄不可用' }; console.warn('scan hands', m.message) }
  }
  worker.postMessage({ type: 'INIT' })
}

async function openCamera() {
  stream?.getTracks().forEach(t => t.stop())
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing.value }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
  const settings = stream.getVideoTracks()[0]?.getSettings()
  mirror.value = settings?.facingMode ? settings.facingMode === 'user' : true // 电脑摄像头不报朝向，按自拍镜像
  video.value!.srcObject = stream; await video.value!.play()
  tracker.clear()
}

async function detect() {
  const v = video.value!, box = letterbox(v.videoWidth, v.videoHeight)
  prepCtx.fillStyle = 'rgb(114,114,114)'; prepCtx.fillRect(0, 0, INPUT, INPUT)
  prepCtx.drawImage(v, box.padX, box.padY, Math.round(v.videoWidth * box.scale), Math.round(v.videoHeight * box.scale))
  const input = new ort.Tensor('float32', toTensor(prepCtx.getImageData(0, 0, INPUT, INPUT).data), [1, 3, INPUT, INPUT])
  const out = await model.run({ [model.inputNames[0]]: input })
  const first = out[model.outputNames[0]], [, rows, stride] = first.dims as number[]
  const data = await first.getData?.() ?? first.data
  for (const name of model.outputNames) out[name].dispose?.()
  // 调试：把模型原始的每一条（分数 ≥ 0.1，不去重不合并）也画出来。
  raw = debug.value ? decode(data, stride, rows, box, 0.1, 1, false) : []
  return decode(data, stride, rows, box)
}

const live = () => { const v = video.value; return v && v.readyState >= 2 && v.videoWidth && !document.hidden ? v : undefined }

async function loop() {
  let count = 0, since = performance.now()
  while (running) {
    const v = live()
    if (v) {
      if (worker && !handBusy && handState.value !== '加载中' && handState.value !== '不可用' && (fistOn.value || skeleton.value)) {
        handBusy = true
        createImageBitmap(v).then(bitmap => worker!.postMessage({ type: 'FRAME', bitmap, timestamp: performance.now(), pose: skeleton.value }, [bitmap])).catch(() => { handBusy = false })
      }
      const t0 = performance.now()
      if (!model) { await new Promise(r => requestAnimationFrame(r)); continue }
      try { tracker.update(await detect(), t0) } catch (cause) { console.warn('scan', cause) }
      inferMs.value = inferMs.value ? inferMs.value * 0.8 + (performance.now() - t0) * 0.2 : performance.now() - t0
      count++
      if (performance.now() - since >= 1000) { fps.value = count; count = 0; since = performance.now() }
    }
    await new Promise(r => requestAnimationFrame(r))
  }
}

function onHands() {
  if (!fistOn.value || viewing.value || saving.value) { fistProgress.value = 0; return }
  const r = fist.update(hands, performance.now())
  fistProgress.value = r.progress
  if (r.fired) void shoot()
}

/* ---------- 画框与骨骼 ---------- */
function draw() {
  const canvas = overlay.value, host = stage.value, v = video.value
  if (canvas && host && v?.videoWidth) {
    const dpr = window.devicePixelRatio || 1, w = host.clientWidth, h = host.clientHeight
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr) }
    const ctx = canvas.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h)
    tracker.ease()
    const map = coverMap(v.videoWidth, v.videoHeight, w, h, mirror.value)
    const at = (p: { x: number; y: number }) => { const b = map.toView({ x: p.x * v.videoWidth, y: p.y * v.videoHeight, w: 0, h: 0 }); return [b.x, b.y] as const }
    if (skeleton.value) {
      lines(ctx, pose.map(p => (p.v > 0.5 ? at(p) : undefined)), POSE_LINES, 'rgba(126,231,179,0.95)', 3)
      for (const hand of hands) lines(ctx, hand.points.map(at), HAND_LINES, hand.gesture === 'Closed_Fist' ? '#ef6e34' : 'rgba(255,255,255,0.9)', 2)
    }
    if (debug.value) for (const d of raw) paintRaw(ctx, map.toView(d), d)
    for (const track of tracker.visible()) paint(ctx, map.toView(track.shown), track)
  }
  frame = requestAnimationFrame(draw)
}

function lines(ctx: CanvasRenderingContext2D, points: (readonly [number, number] | undefined)[], pairs: [number, number][], color: string, width: number) {
  if (!points.length) return
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath()
  for (const [a, b] of pairs) { const p = points[a], q = points[b]; if (p && q) { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]) } }
  ctx.stroke()
  for (const p of points) if (p) { ctx.beginPath(); ctx.arc(p[0], p[1], width + 1, 0, Math.PI * 2); ctx.fill() }
}

function paint(ctx: CanvasRenderingContext2D, b: Box, track: Track) {
  const corner = Math.min(28, b.w / 3, b.h / 3)
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(b.x, b.y, b.w, b.h)
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath()
  for (const [x, y, dx, dy] of [[b.x, b.y, 1, 1], [b.x + b.w, b.y, -1, 1], [b.x, b.y + b.h, 1, -1], [b.x + b.w, b.y + b.h, -1, -1]]) { ctx.moveTo(x + dx * corner, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * corner) }
  ctx.stroke()
  const text = debug.value ? `${NAMES[track.cls] ?? '衣物'} ${Math.round(track.score * 100)}%` : kindLabel(track.cls)
  ctx.font = '600 14px system-ui, -apple-system, "PingFang SC", sans-serif'
  const tw = ctx.measureText(text).width + 20, ty = b.y >= 34 ? b.y - 32 : b.y + 6
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.beginPath(); ctx.roundRect(b.x, ty, tw, 26, 13); ctx.fill()
  ctx.fillStyle = '#2b2724'; ctx.fillText(text, b.x + 10, ty + 18)
}

function paintRaw(ctx: CanvasRenderingContext2D, b: Box, d: Detection) {
  ctx.save(); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = d.score >= 0.35 ? '#7fd1ff' : '#ffd37f'; ctx.strokeRect(b.x, b.y, b.w, b.h)
  ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = ctx.strokeStyle; ctx.fillText(`${NAMES[d.cls] ?? ''} ${Math.round(d.score * 100)}`, b.x + 3, b.y + b.h - 4); ctx.restore()
}

/* ---------- 拍摄与暂存 ---------- */
function tap(event: PointerEvent) {
  const v = video.value, host = stage.value
  if (!v?.videoWidth || !host) return
  const rect = host.getBoundingClientRect(), map = coverMap(v.videoWidth, v.videoHeight, host.clientWidth, host.clientHeight, mirror.value)
  const point = map.toFrame(event.clientX - rect.left, event.clientY - rect.top), hit = pick(tracker.visible(), point.x, point.y)
  if (hit) void shoot(hit)
}

async function shoot(tapped?: Track) {
  const v = live(), account = owner()
  if (!v || !account) return
  const shot = document.createElement('canvas'); shot.width = v.videoWidth; shot.height = v.videoHeight
  shot.getContext('2d')!.drawImage(v, 0, 0)
  const visible = tracker.visible()
  const garments: ShotGarment[] = visible.map(t => ({ x: t.x, y: t.y, w: t.w, h: t.h, cls: t.cls, score: t.score, candidates: candidates(t.votes) }))
  const chosen = tapped ? visible.indexOf(tapped) : primaryIndex(garments, v.videoWidth, v.videoHeight)
  flash.value = true; playSound('pop'); setTimeout(() => { flash.value = false }, 160)
  const blob = await new Promise<Blob | null>(resolve => shot.toBlob(resolve, 'image/jpeg', 0.92))
  if (!blob) { message.error('拍照没成功，再试一次'); return }
  const url = URL.createObjectURL(blob)
  flyer.value = url; setTimeout(() => { if (flyer.value === url) flyer.value = '' }, 520)
  const item: Shot = { id: createUuid(), owner: account, url, blob, width: v.videoWidth, height: v.videoHeight, garments, pick: chosen, status: 'ready', created: Date.now() }
  shots.value.push(item); persist(item)
}

/* ---------- 本机保存 ---------- */
const owner = () => closet.user?.username
function persist(shot: Shot) {
  const { url: _url, status, ...rest } = shot
  void putShot({ ...rest, status: status === 'saving' ? 'ready' : status }).catch(() => message.error('本机空间不足，这张照片没有存下'))
}
async function restore(account?: string) {
  for (const s of shots.value) URL.revokeObjectURL(s.url)
  shots.value = []
  if (!account) return
  try { shots.value = (await loadShots(account)).map(s => ({ ...s, url: URL.createObjectURL(s.blob) })) } catch { /* 本机存储不可用时只在本页暂存 */ }
}
watch(() => closet.user?.username, account => { void restore(account) }, { immediate: true })

function choose(shot: Shot, index: number) { if (shot.status !== 'ready' && shot.status !== 'error') return; shot.pick = index; persist(shot) }

function remove(shot: Shot) {
  URL.revokeObjectURL(shot.url); shots.value = shots.value.filter(s => s.id !== shot.id); void deleteShots([shot.id])
  if (viewing.value?.id === shot.id) viewing.value = undefined
}

const pct = (v: number) => `${Math.round(v * 100)}%`
function boxStyle(shot: Shot, g: ShotGarment) { return { left: pct(g.x / shot.width), top: pct(g.y / shot.height), width: pct(g.w / shot.width), height: pct(g.h / shot.height) } }
function where(shot: Shot, g: ShotGarment) { return `左 ${pct(g.x / shot.width)} · 上 ${pct(g.y / shot.height)} · 宽 ${pct(g.w / shot.width)} · 高 ${pct(g.h / shot.height)}` }
const pickedLabel = (shot: Shot) => shot.pick >= 0 && shot.garments[shot.pick] ? kindLabel(shot.garments[shot.pick].cls) : '未指定'

async function intakeAll() {
  const account = owner()
  if (!account || saving.value || !pending.value.length) return
  saving.value = true; let done = 0
  for (const shot of pending.value) {
    shot.status = 'saving'
    try {
      const g = shot.garments[shot.pick]
      await savePhoto(account, new File([shot.blob], `scan-${shot.id}.jpg`, { type: 'image/jpeg' }), 'BASE_READY', session, false, false, g ? toHint(g, shot.width, shot.height) : undefined)
      shot.status = 'saved'; shot.error = undefined; done++
    } catch (cause) { shot.status = 'error'; shot.error = cause instanceof Error ? cause.message : '没有保存成功' }
    persist(shot)
  }
  void pumpUploads(() => closet.user?.username)
  saving.value = false
  if (done) { playSound('success'); message.success(`${done} 件已交给快速添加，正在整理`) }
}

function clearSaved() {
  const saved = shots.value.filter(s => s.status === 'saved')
  for (const s of saved) URL.revokeObjectURL(s.url)
  shots.value = shots.value.filter(s => s.status !== 'saved'); void deleteShots(saved.map(s => s.id))
}

async function flip() {
  facing.value = facing.value === 'environment' ? 'user' : 'environment'
  try { await openCamera() } catch { message.error('切换镜头失败') }
}

onMounted(async () => {
  startHands()
  const loading = loadModel().catch(cause => {
    const weights = step('model'), runtime = step('runtime'), start = step('start')
    for (const s of [runtime, weights, start]) if (s.state !== 'done') { s.state = 'fail'; s.note = '没成功' }
    start.note = `衣物识别不可用：${cause instanceof Error ? cause.message : String(cause)}`.slice(0, 80)
    console.warn('scan model', cause)
  })
  const camera = step('camera')
  try {
    await openCamera()
    camera.state = 'done'; status.value = 'ready'; running = true; void loop(); frame = requestAnimationFrame(draw)
  } catch (cause) {
    camera.state = 'fail'; status.value = 'error'; console.warn('scan camera', cause)
    problem.value = cause instanceof DOMException && cause.name === 'NotAllowedError' ? '没有拿到摄像头权限，请在浏览器地址栏允许使用摄像头' : !window.isSecureContext ? '摄像头需要 HTTPS 或 localhost 打开' : `镜头没打开：${cause instanceof Error ? cause.message : String(cause)}`.slice(0, 120)
    camera.note = '没打开'
  }
  await loading
})
onBeforeUnmount(() => {
  running = false; cancelAnimationFrame(frame); stream?.getTracks().forEach(t => t.stop()); void model?.release?.()
  worker?.postMessage({ type: 'CLOSE' }); for (const s of shots.value) URL.revokeObjectURL(s.url)
})
</script>

<template>
  <div class="scan-lab">
    <div ref="stage" class="scan-stage" @pointerup="tap">
      <video ref="video" :class="{ mirror }" playsinline muted />
      <canvas ref="overlay" />
      <div v-if="flash" class="scan-flash" />
      <div v-if="status === 'error'" class="scan-state"><span>{{ problem }}</span></div>
      <div v-if="fistProgress > 0" class="scan-fist" :style="{ '--p': fistProgress }"><span>握住拍摄</span></div>
    </div>
    <img v-if="flyer" :src="flyer" class="scan-flyer" alt="" />

    <header class="scan-top">
      <a-button shape="round" @click="router.back()">返回</a-button>
      <span class="scan-title">扫一扫</span>
      <div class="scan-top-actions">
        <a-button shape="round" @click="flip">翻转</a-button>
        <a-popover v-model:open="menu" trigger="click" placement="bottomRight" :z-index="1100">
          <template #content>
            <div class="scan-menu">
              <label><span>握拳拍摄</span><a-switch v-model:checked="fistOn" size="small" /></label>
              <label><span>骨骼线条</span><a-switch v-model:checked="skeleton" size="small" /></label>
              <label><span>原始检测</span><a-switch v-model:checked="debug" size="small" /></label>
              <p class="scan-muted">{{ info }}</p>
              <p class="scan-muted">实验功能：框和品类由本机小模型给出，入柜后以识图结果为准。</p>
            </div>
          </template>
          <a-button shape="round">更多</a-button>
        </a-popover>
      </div>
    </header>

    <Transition name="scan-fade">
      <div v-if="showLoading" class="scan-loading" role="status" aria-live="polite">
        <div class="scan-loading-head"><strong>{{ loadingTitle }}</strong><span>{{ loadingPercent }}%</span></div>
        <a-progress :percent="loadingPercent" :show-info="false" size="small" stroke-color="#ef6e34" :status="steps.some(s => s.state === 'fail') ? 'exception' : 'active'" />
        <ul>
          <li v-for="s in steps" :key="s.key" :class="s.state"><span>{{ s.label }}</span><span>{{ stepText(s) }}</span></li>
        </ul>
        <p>第一次要下载约 46 MB，之后从浏览器缓存读取会快很多。{{ step('camera').state === 'done' ? '镜头已经能拍了，框会在识别准备好后出现。' : '' }}</p>
        <a-button v-if="steps.some(s => s.state === 'fail') || steps.every(s => s.state === 'done')" size="small" shape="round" @click="showLoading = false">知道了</a-button>
      </div>
    </Transition>

    <footer class="scan-bottom">
      <p class="scan-tip">{{ fistOn ? '握拳、点框或按快门拍下' : '点框或按快门拍下' }}</p>
      <div v-if="shots.length" class="scan-tray">
        <button v-for="shot in shots" :key="shot.id" type="button" class="scan-thumb" :class="shot.status" @click="viewing = shot">
          <img :src="shot.url" alt="拍下的照片" /><span>{{ shot.status === 'saved' ? '已入柜' : shot.status === 'saving' ? '入柜中' : shot.status === 'error' ? '没成功' : pickedLabel(shot) }}</span>
        </button>
      </div>
      <div class="scan-bar">
        <a-button v-if="shots.some(s => s.status === 'saved')" type="link" class="scan-link" @click="clearSaved">清掉已入柜</a-button><span v-else />
        <button type="button" class="scan-shutter" aria-label="拍下" :disabled="status !== 'ready'" @click="shoot()" />
        <a-button type="primary" shape="round" size="large" class="scan-commit" :disabled="!pending.length" :loading="saving" @click="intakeAll">收进衣柜{{ pending.length ? ` ${pending.length}` : '' }}</a-button>
      </div>
    </footer>

    <a-modal :open="Boolean(viewing)" title="这张照片" :footer="null" width="min(720px, calc(100vw - 16px))" :z-index="1100" class="scan-modal" @cancel="viewing = undefined">
      <template v-if="viewing">
        <div class="scan-preview"><div class="scan-preview-frame">
          <img :src="viewing.url" alt="拍下的照片" />
          <button v-for="(g, i) in viewing.garments" :key="i" type="button" class="scan-preview-box" :class="{ picked: viewing.pick === i }" :style="boxStyle(viewing, g)" :disabled="viewing.status === 'saving' || viewing.status === 'saved'" @click="choose(viewing, i)"><span>{{ kindLabel(g.cls) }}</span></button>
        </div></div>
        <p v-if="!viewing.garments.length" class="scan-muted">这张没框出衣物，入柜时交给识图判断主体。</p>
        <a-radio-group :value="viewing.pick" class="scan-garments" :disabled="viewing.status === 'saving' || viewing.status === 'saved'" @change="(e: any) => choose(viewing!, e.target.value)">
          <a-radio v-for="(g, i) in viewing.garments" :key="i" :value="i" class="scan-garment">
            <strong>{{ NAMES[g.cls] }}</strong><span class="scan-muted"> · 把握 {{ pct(g.score) }}</span>
            <div class="scan-muted">可能是：{{ g.candidates.map(c => `${c.label} ${pct(c.share)}`).join(' · ') || NAMES[g.cls] }}</div>
            <div class="scan-muted">框的位置：{{ where(viewing, g) }}</div>
          </a-radio>
          <a-radio :value="-1" class="scan-garment"><strong>不指定</strong><div class="scan-muted">整张照片交给识图，自己判断收哪件</div></a-radio>
        </a-radio-group>
        <p v-if="viewing.error" class="scan-error">{{ viewing.error }}</p>
        <div class="scan-modal-actions">
          <a-button danger :disabled="viewing.status === 'saving'" @click="remove(viewing)">删掉这张</a-button>
          <a-button type="primary" @click="viewing = undefined">好了</a-button>
        </div>
      </template>
    </a-modal>
  </div>
</template>

<style scoped>
.scan-lab{position:fixed;inset:0;z-index:1000;background:#111;color:#fff;overflow:hidden}
.scan-stage{position:absolute;inset:0;touch-action:manipulation}
.scan-stage video,.scan-stage canvas{position:absolute;inset:0;width:100%;height:100%}
.scan-stage video{object-fit:cover}
.scan-stage video.mirror{transform:scaleX(-1)}
.scan-flash{position:absolute;inset:0;background:#fff;opacity:.75;pointer-events:none;animation:scan-flash .16s ease-out forwards}
@keyframes scan-flash{to{opacity:0}}
.scan-flyer{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:1002;pointer-events:none;transform-origin:16px calc(100% - 40px);animation:scan-fly .5s cubic-bezier(.4,0,.2,1) forwards;box-shadow:0 8px 30px #0008}
@keyframes scan-fly{0%{transform:scale(1);border-radius:0}100%{transform:scale(.1);border-radius:60px;opacity:.6}}
.scan-loading{position:absolute;left:50%;top:calc(72px + env(safe-area-inset-top));transform:translateX(-50%);width:min(360px,calc(100vw - 24px));padding:14px 16px;border-radius:16px;background:#1b1918e8;backdrop-filter:blur(8px);color:#f3efe9;z-index:2;box-shadow:0 8px 24px #0006}
.scan-loading-head{display:flex;justify-content:space-between;align-items:baseline;font-size:14px}
.scan-loading-head span{font-variant-numeric:tabular-nums;color:#cfc8bf}
.scan-loading ul{list-style:none;margin:8px 0;padding:0;font-size:13px}
.scan-loading li{display:flex;justify-content:space-between;gap:12px;padding:3px 0;color:#cfc8bf;font-variant-numeric:tabular-nums}
.scan-loading li.load{color:#fff}.scan-loading li.done span:last-child{color:#7ee7b3}.scan-loading li.fail span:last-child{color:#ff9c8a}
.scan-loading p{margin:0 0 8px;font-size:12px;line-height:1.5;color:#a9a29a}
.scan-loading :deep(.ant-progress){margin:6px 0 0}
.scan-fade-leave-active{transition:opacity .3s}.scan-fade-leave-to{opacity:0}
.scan-state{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#ddd;padding:24px;text-align:center}
.scan-fist{position:absolute;left:50%;top:22%;transform:translateX(-50%);width:96px;height:96px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(#ef6e34 calc(var(--p)*360deg),#fff3 0);pointer-events:none}
.scan-fist span{width:80px;height:80px;border-radius:50%;background:#000a;display:grid;place-items:center;font-size:13px}
.scan-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(12px + env(safe-area-inset-top)) 16px 24px;background:linear-gradient(#0009,#0000)}
.scan-title{font-weight:600;font-size:16px}
.scan-top-actions{display:flex;gap:8px}
.scan-menu{display:flex;flex-direction:column;gap:12px;width:220px}
.scan-menu label{display:flex;align-items:center;justify-content:space-between;gap:12px}
.scan-menu p{margin:0;font-size:12px;line-height:1.5}
.scan-bottom{position:absolute;left:0;right:0;bottom:0;padding:32px 16px calc(16px + env(safe-area-inset-bottom));background:linear-gradient(#0000,#000b 45%)}
.scan-tip{margin:0 0 12px;font-size:13px;text-align:center;color:#eee}
.scan-tray{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 12px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.scan-tray::-webkit-scrollbar{display:none}
.scan-thumb{position:relative;flex:none;width:60px;height:60px;padding:0;border:2px solid #fff;border-radius:12px;overflow:hidden;background:#222;cursor:pointer}
.scan-thumb img{width:100%;height:100%;object-fit:cover}
.scan-thumb span{position:absolute;left:0;right:0;bottom:0;font-size:10px;line-height:16px;background:#000a;color:#fff;text-align:center}
.scan-thumb.saved{opacity:.55}.scan-thumb.error{border-color:#ff7875}
.scan-bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;max-width:560px;margin:0 auto}
.scan-bar>:first-child{justify-self:start}
.scan-shutter{width:72px;height:72px;border-radius:50%;border:4px solid #fff;background:#fff3;box-shadow:inset 0 0 0 4px #0006;cursor:pointer;touch-action:manipulation}
.scan-shutter:active{background:#fff;transform:scale(.94)}
.scan-shutter:disabled{opacity:.4}
.scan-commit{justify-self:end;min-width:112px}
.scan-link{color:#ddd;padding:0}
.scan-preview{text-align:center;line-height:0;margin-bottom:16px}
.scan-preview-frame{position:relative;display:inline-block;max-width:100%}
.scan-preview-frame img{display:block;max-width:100%;max-height:52vh;border-radius:12px}
.scan-preview-box{position:absolute;border:2px dashed #fff;background:#ffffff14;border-radius:6px;padding:0;cursor:pointer}
.scan-preview-box.picked{border:3px solid #ef6e34;background:#ef6e3422}
.scan-preview-box span{position:absolute;left:4px;top:4px;line-height:18px;font-size:12px;padding:0 8px;border-radius:9px;background:#fffe;color:#2b2724}
.scan-garments{display:flex;flex-direction:column;gap:12px;width:100%}
.scan-garment{white-space:normal}
.scan-muted{color:#8a8580;font-size:13px}
.scan-error{color:#cf1322}
.scan-modal-actions{display:flex;justify-content:space-between;margin-top:20px}
@media (max-width:640px){.scan-top{padding-left:12px;padding-right:12px}.scan-shutter{width:68px;height:68px}.scan-commit{min-width:0}}
</style>
