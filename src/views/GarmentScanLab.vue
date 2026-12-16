<script setup lang="ts">
/**
 * 实验页：扫一扫收衣服（/lab/scan，不挂入口）。镜头里实时框出衣物，点框或对准不动就拍下，
 * 带着这个框走快速添加（真框会触发“有框时提前整理”）。模型只在本机演示用，见 scripts/setup-scan.mjs。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { useClosetStore } from '../stores/closet'
import { createUuid } from '../domain/id'
import { savePhoto, pumpUploads } from '../services/quickIntake'
import { playSound } from '../services/sound'
import { INPUT, NAMES, Steady, Tracker, coverMap, decode, kindLabel, letterbox, pick, toTensor, type Detection, type Track } from '../lab/garmentDetect'

const router = useRouter(), closet = useClosetStore()
const stage = ref<HTMLElement>(), video = ref<HTMLVideoElement>(), overlay = ref<HTMLCanvasElement>()
const status = ref<'loading' | 'ready' | 'error'>('loading'), problem = ref(''), backend = ref(''), inferMs = ref(0), fps = ref(0)
const facing = ref<'environment' | 'user'>('environment'), mirror = ref(false), auto = ref(false), debug = ref(false), taken = ref(0), flash = ref(false), busy = ref(false)
const session = createUuid(), tracker = new Tracker(), steady = new Steady()
let raw: Detection[] = [], stream: MediaStream | undefined, model: any, ort: any, running = false, frame = 0, progress = 0, cooldownUntil = 0
const prep = document.createElement('canvas'); prep.width = prep.height = INPUT
const prepCtx = prep.getContext('2d', { willReadFrequently: true })!

const info = computed(() => status.value === 'ready' ? `${backend.value} · 每帧 ${Math.round(inferMs.value)} ms · ${fps.value} 帧/秒` : status.value === 'loading' ? '正在加载模型…' : problem.value)

async function loadModel() {
  ort = await import('onnxruntime-web/webgpu')
  // 只指定 .wasm：胶水脚本已打进 onnxruntime-web/webgpu 的 bundle 里；给前缀字符串会让它去 import public 里的 .mjs，Vite 开发服务器会拒绝。
  ort.env.wasm.wasmPaths = { wasm: '/lab-scan/ort/ort-wasm-simd-threaded.asyncify.wasm' }
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1
  const url = '/lab-scan/yolo-df2.onnx'
  if ('gpu' in navigator) {
    try { model = await ort.InferenceSession.create(url, { executionProviders: ['webgpu'] }); backend.value = 'WebGPU'; return } catch { /* 回落到 WASM */ }
  }
  model = await ort.InferenceSession.create(url, { executionProviders: ['wasm'] }); backend.value = 'WASM'
}

async function openCamera() {
  stream?.getTracks().forEach(t => t.stop())
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing.value }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
  const settings = stream.getVideoTracks()[0]?.getSettings()
  mirror.value = settings?.facingMode ? settings.facingMode === 'user' : true // 电脑摄像头不报朝向，按自拍镜像
  video.value!.srcObject = stream; await video.value!.play()
  tracker.clear(); steady.reset()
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
  // 调试：把模型原始的每一条（分数 ≥ 0.1，不去重不合并）也画出来，看它到底有没有看到内搭。
  raw = debug.value ? decode(data, stride, rows, box, 0.1, 1, false) : []
  return decode(data, stride, rows, box)
}

async function loop() {
  let count = 0, since = performance.now()
  while (running) {
    const v = video.value
    if (v && v.readyState >= 2 && v.videoWidth && !document.hidden && !busy.value) {
      const t0 = performance.now()
      try { tracker.update(await detect(), t0) } catch (cause) { console.warn('scan', cause) }
      inferMs.value = inferMs.value ? inferMs.value * 0.8 + (performance.now() - t0) * 0.2 : performance.now() - t0
      count++
      if (performance.now() - since >= 1000) { fps.value = count; count = 0; since = performance.now() }
      const visible = tracker.visible()
      progress = auto.value && t0 > cooldownUntil ? steady.progress(visible, v.videoWidth * v.videoHeight, t0) : 0
      if (progress >= 1) void take(visible[0])
    }
    await new Promise(r => requestAnimationFrame(r))
  }
}

function draw() {
  const canvas = overlay.value, host = stage.value, v = video.value
  if (canvas && host && v?.videoWidth) {
    const dpr = window.devicePixelRatio || 1, w = host.clientWidth, h = host.clientHeight
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr) }
    const ctx = canvas.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h)
    tracker.ease()
    const map = coverMap(v.videoWidth, v.videoHeight, w, h, mirror.value)
    if (debug.value) for (const d of raw) paintRaw(ctx, map.toView(d), d)
    for (const track of tracker.visible()) paint(ctx, map.toView(track.shown), track)
  }
  frame = requestAnimationFrame(draw)
}

function paint(ctx: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }, track: Track) {
  const corner = Math.min(28, b.w / 3, b.h / 3)
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(b.x, b.y, b.w, b.h)
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath()
  for (const [x, y, dx, dy] of [[b.x, b.y, 1, 1], [b.x + b.w, b.y, -1, 1], [b.x, b.y + b.h, 1, -1], [b.x + b.w, b.y + b.h, -1, -1]]) { ctx.moveTo(x + dx * corner, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * corner) }
  ctx.stroke()
  if (progress > 0 && tracker.visible().length === 1) { ctx.strokeStyle = '#ef6e34'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(b.x, b.y + b.h + 8); ctx.lineTo(b.x + b.w * progress, b.y + b.h + 8); ctx.stroke() }
  const text = debug.value ? `${NAMES[track.cls] ?? '衣物'} ${Math.round(track.score * 100)}%` : kindLabel(track.cls)
  ctx.font = '600 14px system-ui, -apple-system, "PingFang SC", sans-serif'
  const tw = ctx.measureText(text).width + 20, ty = b.y >= 34 ? b.y - 32 : b.y + 6
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.beginPath(); ctx.roundRect(b.x, ty, tw, 26, 13); ctx.fill()
  ctx.fillStyle = '#2b2724'; ctx.fillText(text, b.x + 10, ty + 18)
}

function paintRaw(ctx: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }, d: Detection) {
  ctx.save(); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = d.score >= 0.35 ? '#7fd1ff' : '#ffd37f'; ctx.strokeRect(b.x, b.y, b.w, b.h)
  ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = ctx.strokeStyle; ctx.fillText(`${NAMES[d.cls] ?? ''} ${Math.round(d.score * 100)}`, b.x + 3, b.y + b.h - 4); ctx.restore()
}

function tap(event: PointerEvent) {
  const v = video.value, host = stage.value
  if (!v?.videoWidth || !host) return
  const rect = host.getBoundingClientRect(), map = coverMap(v.videoWidth, v.videoHeight, host.clientWidth, host.clientHeight, mirror.value)
  const point = map.toFrame(event.clientX - rect.left, event.clientY - rect.top), hit = pick(tracker.visible(), point.x, point.y)
  if (hit) void take(hit); else message.info('点一下框住的衣服，就收这一件')
}

async function take(track: Track) {
  const v = video.value, account = closet.user?.username
  if (!v || busy.value || !account) return
  busy.value = true; cooldownUntil = performance.now() + 3000; steady.reset(); progress = 0
  try {
    const shot = document.createElement('canvas'); shot.width = v.videoWidth; shot.height = v.videoHeight
    shot.getContext('2d')!.drawImage(v, 0, 0)
    flash.value = true; playSound('pop'); setTimeout(() => { flash.value = false }, 180)
    const blob = await new Promise<Blob | null>(resolve => shot.toBlob(resolve, 'image/jpeg', 0.92))
    if (!blob) throw new Error('拍照没成功，再试一次')
    // 框四周各放宽 4%，别把袖口、裙摆切掉；识图会再给自己的框。
    const pad = 0.04, x = Math.max(0, track.x / v.videoWidth - pad), y = Math.max(0, track.y / v.videoHeight - pad)
    const hint = { kind: 'BOX' as const, x, y, width: Math.min(1 - x, track.w / v.videoWidth + pad * 2), height: Math.min(1 - y, track.h / v.videoHeight + pad * 2), label: NAMES[track.cls] }
    await savePhoto(account, new File([blob], `scan-${Date.now()}.jpg`, { type: 'image/jpeg' }), 'BASE_READY', session, false, false, hint)
    void pumpUploads(() => closet.user?.username)
    taken.value++
    message.success(`收下了：${hint.label}，正在整理`)
  } catch (cause) { message.error(cause instanceof Error ? cause.message : '没有收下，再试一次') }
  finally { busy.value = false }
}

async function flip() {
  facing.value = facing.value === 'environment' ? 'user' : 'environment'
  try { await openCamera() } catch { message.error('切换镜头失败') }
}

onMounted(async () => {
  const fail = (part: string, cause: unknown) => {
    status.value = 'error'; console.warn('scan', part, cause)
    const detail = cause instanceof Error ? `${cause.name}: ${cause.message}`.slice(0, 160) : String(cause)
    problem.value = part === '摄像头' && cause instanceof DOMException && cause.name === 'NotAllowedError' ? '没有拿到摄像头权限' : part === '摄像头' && !window.isSecureContext ? '摄像头需要 HTTPS 或 localhost 打开' : `${part}没加载成功：${detail}`
  }
  const [camera, loaded] = await Promise.allSettled([openCamera(), loadModel()])
  if (camera.status === 'rejected') return fail('摄像头', camera.reason)
  if (loaded.status === 'rejected') return fail('模型', loaded.reason)
  status.value = 'ready'; running = true; void loop(); frame = requestAnimationFrame(draw)
})
onBeforeUnmount(() => { running = false; cancelAnimationFrame(frame); stream?.getTracks().forEach(t => t.stop()); void model?.release?.() })
</script>

<template>
  <div class="scan-lab">
    <div ref="stage" class="scan-stage" @pointerup="tap">
      <video ref="video" :class="{ mirror }" playsinline muted />
      <canvas ref="overlay" />
      <div v-if="flash" class="scan-flash" />
      <div v-if="status !== 'ready'" class="scan-state"><a-spin v-if="status === 'loading'" /><span>{{ info }}</span></div>
    </div>
    <header class="scan-top">
      <a-button shape="round" @click="router.back()">返回</a-button>
      <span class="scan-title">扫一扫收衣服 <em>实验</em></span>
      <a-button shape="round" @click="flip">翻转镜头</a-button>
    </header>
    <footer class="scan-bottom">
      <p class="scan-info">{{ info }}</p>
      <p class="scan-tip">点一下框住的衣服就收这一件{{ auto ? '；只有一件时对准不动会自动收' : '' }}</p>
      <div class="scan-actions">
        <label class="scan-auto"><a-switch v-model:checked="auto" size="small" /> 对准自动收</label>
        <label class="scan-auto"><a-switch v-model:checked="debug" size="small" /> 显示原始检测</label>
        <RouterLink v-if="taken" to="/add" class="scan-count">本次收了 {{ taken }} 件，去看看</RouterLink>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.scan-lab{position:fixed;inset:0;z-index:1000;background:#111;color:#fff;overflow:hidden}
.scan-stage{position:absolute;inset:0;touch-action:manipulation}
.scan-stage video,.scan-stage canvas{position:absolute;inset:0;width:100%;height:100%}
.scan-stage video{object-fit:cover}
.scan-stage video.mirror{transform:scaleX(-1)}
.scan-flash{position:absolute;inset:0;background:#fff;opacity:.7;pointer-events:none}
.scan-state{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#ddd}
.scan-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;padding:calc(12px + env(safe-area-inset-top)) 16px 12px;background:linear-gradient(#0008,#0000)}
.scan-title{font-weight:600}
.scan-title em{font-style:normal;font-size:12px;margin-left:6px;padding:1px 8px;border-radius:10px;background:#fff3;font-weight:400}
.scan-bottom{position:absolute;left:0;right:0;bottom:0;padding:16px 16px calc(18px + env(safe-area-inset-bottom));background:linear-gradient(#0000,#000a);text-align:center}
.scan-info{margin:0;font-size:12px;color:#ccc;font-variant-numeric:tabular-nums}
.scan-tip{margin:6px 0 10px;font-size:14px}
.scan-actions{display:flex;align-items:center;justify-content:center;gap:16px;flex-wrap:wrap}
.scan-auto{display:inline-flex;align-items:center;gap:8px;font-size:14px}
.scan-count{color:#fff;text-decoration:underline}
</style>
