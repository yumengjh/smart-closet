<script setup lang="ts">
/** 镜头中：画面铺满整个屏幕，控件浮在上面；选玩法的面板点开才出现，点一下画面可以把控件都收起来。 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import PlayFace from './PlayFace.vue'
import { neighbor, playTime, type Play, type PlayCategory } from './plays'
import type { MirrorPhase } from './session'
import type { Media } from '../tryon/api'
import { mediaUrl } from '../services/urls'
import { autoFit, swipeDirection, type Fit } from '../tryon/stage'

const props = defineProps<{ plays: Play[]; categories: PlayCategory[]; play: Play; phase: MirrorPhase; remaining: number; share: number; waiting: number; ratio: number; changing: boolean; error: string; recording: boolean; recorded: number; saving: boolean; last?: Media; canStart: boolean; note: string }>()
const emit = defineEmits<{ pick: [play: Play]; close: []; start: []; cancel: []; flip: []; photo: []; record: []; stopRecord: []; shots: []; dismiss: [] }>()
const root = ref<HTMLElement>(), host = ref<HTMLElement>(), tray = ref<HTMLElement>()
defineExpose({ host })
const live = computed(() => props.phase === 'live')
const choosing = ref(false), bare = ref(false), raw = ref(false), fitChoice = ref<Fit>(), size = ref({ width: innerWidth, height: innerHeight }), full = ref(false)
const fit = computed<Fit>(() => fitChoice.value ?? (props.ratio ? autoFit(size.value.width, size.value.height, props.ratio) : 'cover'))
const canFull = Boolean(document.fullscreenEnabled) && matchMedia('(pointer: fine)').matches
const quiet = computed(() => bare.value && live.value && !props.error)
const status = computed(() => {
  switch (props.phase) {
    case 'opening': return '正在打开镜头'
    case 'starting': return '魔镜准备中'
    case 'queued': return `前面还有人，最多再等 ${props.waiting} 秒`
    case 'offered': return `轮到你了，${props.waiting} 秒内点开始`
    case 'stopping': return '正在结束'
    default: return ''
  }
})
const main = computed(() => {
  switch (props.phase) {
    case 'preview': return { label: '开始变', word: '开始', act: () => emit('start'), off: !props.canStart }
    case 'offered': return { label: '开始变', word: '开始', act: () => emit('start'), off: false }
    case 'starting': case 'queued': return { label: '取消', icon: 'close' as const, act: () => emit('cancel'), off: false }
    case 'live': return props.recording ? { label: '结束录像', icon: 'stop' as const, act: () => emit('stopRecord'), off: false } : { label: '拍照', act: () => emit('photo'), off: false }
    default: return { label: '请稍等', act: () => {}, off: true }
  }
})
// 快门：点一下拍照，按住录像、松手结束。麦克风授权弹窗会打断按住的动作，那时改成再点一下结束。
let hold = 0, held = false, skip = false
function shutterDown() { skip = false; if (!live.value || props.recording || props.saving) return; held = false; hold = window.setTimeout(() => { held = true; skip = true; emit('record') }, 450) }
function shutterUp() { clearTimeout(hold); if (held && props.recording) emit('stopRecord'); held = false }
function shutterClick() { if (skip) { skip = false; return } if (!props.saving) main.value.act() }
// 画面手势：左右滑换玩法；点一下先收面板，再点收起或显示全部控件。
let down: { x: number; y: number } | undefined
function release(e: PointerEvent) {
  if (!down) return
  const dx = e.clientX - down.x, dy = e.clientY - down.y, way = swipeDirection(dx, dy); down = undefined
  if (way) { const next = neighbor(props.plays, props.play.id, way === 'left' ? 1 : -1); if (next && ['preview', 'live'].includes(props.phase)) emit('pick', next); return }
  if (Math.hypot(dx, dy) > 12) return
  if (choosing.value) choosing.value = false
  else if (live.value) bare.value = !bare.value
}
async function toggleTray() { choosing.value = !choosing.value; if (choosing.value) { await nextTick(); reveal(false) } }
function reveal(smooth = true) {
  const row = tray.value, on = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (row && on) row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' })
}
function toCategory(key: string) { const first = props.plays.find(p => p.category === key); tray.value?.querySelector<HTMLElement>(`[data-id="${first?.id}"]`)?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: 'smooth' }) }
// 换到新玩法时把名字打在画面上两秒。
const banner = ref(''); let bannerTimer = 0
function announce() { banner.value = props.play.name; clearTimeout(bannerTimer); bannerTimer = window.setTimeout(() => { banner.value = '' }, 2000) }
watch(() => props.play.id, async () => { announce(); await nextTick(); reveal() })
watch(live, on => { bare.value = false; raw.value = false; if (on) announce() })
async function toggleFull() { try { if (document.fullscreenElement) await document.exitFullscreen(); else await root.value?.requestFullscreen() } catch { /* 全屏只是增强 */ } }
const measure = () => { size.value = { width: root.value?.clientWidth || innerWidth, height: root.value?.clientHeight || innerHeight } }
const fullChanged = () => { full.value = document.fullscreenElement === root.value }
const keys = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return; if (choosing.value) choosing.value = false; else if (bare.value) bare.value = false }
let watcher: ResizeObserver | undefined
onMounted(() => { watcher = new ResizeObserver(measure); watcher.observe(root.value!); document.addEventListener('fullscreenchange', fullChanged); window.addEventListener('keydown', keys) })
onBeforeUnmount(() => { watcher?.disconnect(); clearTimeout(hold); clearTimeout(bannerTimer); document.removeEventListener('fullscreenchange', fullChanged); window.removeEventListener('keydown', keys); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}) })
</script>

<template>
  <div ref="root" class="stage" :class="{ live, raw, quiet, recording }" :style="{ '--fit': fit }">
    <div ref="host" class="host" />
    <div class="touch" @pointerdown="down = { x: $event.clientX, y: $event.clientY }" @pointerup="release" @pointercancel="down = undefined" />

    <header>
      <button type="button" class="tool ui" :aria-label="live ? '结束并返回' : '返回'" @click="emit('close')"><MIcon name="close" /></button>
      <div v-if="live" class="time" :class="{ low: remaining <= 15 }" role="timer" :aria-label="`还剩 ${playTime(remaining)}`"><i :style="{ transform: `scaleX(${share})` }" /><b>{{ recording ? `录像 ${Math.floor(recorded)} 秒` : playTime(remaining) }}</b></div>
      <div v-else-if="status" class="time" role="status"><b>{{ status }}</b></div>
      <div class="tools ui">
        <button type="button" class="tool" aria-label="切换前后镜头" title="切换前后镜头" :disabled="recording || !['preview', 'live'].includes(phase)" @click="emit('flip')"><MIcon name="flip" /></button>
        <button v-if="live" type="button" class="tool" :aria-pressed="raw" :aria-label="raw ? '看效果' : '看原样'" :title="raw ? '看效果' : '看原样'" @click="raw = !raw"><MIcon name="compare" /></button>
        <button type="button" class="tool" :aria-label="fit === 'cover' ? '显示完整画面' : '铺满屏幕'" :title="fit === 'cover' ? '显示完整画面' : '铺满屏幕'" @click="fitChoice = fit === 'cover' ? 'contain' : 'cover'"><MIcon name="fit" /></button>
        <button v-if="live && !recording" type="button" class="tool" aria-label="录像" title="录像" :disabled="saving" @click="emit('record')"><MIcon name="video" /></button>
        <button v-if="canFull" type="button" class="tool" :aria-label="full ? '退出全屏' : '全屏'" :title="full ? '退出全屏' : '全屏'" @click="toggleFull"><MIcon name="full" /></button>
      </div>
    </header>

    <Transition name="pop"><p v-if="live && banner && !raw" :key="banner" class="banner" aria-live="polite">{{ banner }}</p></Transition>
    <p v-if="raw && live" class="banner plain">原来的样子</p>

    <div class="bottom">
      <div v-if="error" class="notice bad" role="alert"><span>{{ error }}</span><button type="button" aria-label="关闭提示" @click="emit('dismiss')"><MIcon name="close" :size="20" /></button></div>
      <div v-else-if="phase === 'preview' && !choosing" class="notice tip"><strong>{{ play.name }}</strong><span>{{ play.hint }}</span></div>
      <Transition name="rise">
        <div v-if="choosing && !recording" class="tray ui">
          <nav aria-label="玩法分类"><button v-for="c in categories" :key="c.key" type="button" :aria-pressed="c.key === play.category" @click="toCategory(c.key)">{{ c.name }}</button></nav>
          <div ref="tray" class="row" role="group" aria-label="全部玩法">
            <button v-for="p in plays" :key="p.id" type="button" :data-id="p.id" :aria-pressed="p.id === play.id" :disabled="!['preview', 'live'].includes(phase)" @click="emit('pick', p)"><i><PlayFace :play="p" thumb /></i><span>{{ p.name }}</span></button>
          </div>
        </div>
      </Transition>
      <div class="deck">
        <button type="button" class="corner arch ui" :class="{ busy: changing }" :aria-expanded="choosing" :aria-label="`换玩法，现在是${play.name}`" :disabled="recording" @click="toggleTray"><i><PlayFace :play="play" thumb /></i><span>换玩法</span></button>
        <button type="button" class="shutter" :class="[phase, { recording }]" :aria-label="main.label" :disabled="main.off" :aria-busy="saving" @pointerdown="shutterDown" @pointerup="shutterUp" @pointercancel="shutterUp" @pointerleave="shutterUp" @contextmenu.prevent @click="shutterClick"><b><MIcon v-if="main.icon" :name="main.icon" /><template v-else-if="main.word">{{ main.word }}</template></b></button>
        <button type="button" class="corner shot ui" aria-label="我拍的" :disabled="recording" @click="emit('shots')"><i><img v-if="last?.type === 'PHOTO'" :src="mediaUrl(last.url)" alt="" /><video v-else-if="last" :src="mediaUrl(last.url)" muted playsinline preload="metadata" /><MIcon v-else name="photo" /></i><span>我拍的</span></button>
      </div>
      <p class="hint ui">{{ live ? recording ? '再点一下结束录像' : '点一下拍照，按住录像' : note }}</p>
    </div>
  </div>
</template>

<style scoped>
.stage { position: absolute; inset: 0; overflow: hidden; color: #fff; background: #111; }
.host { position: absolute; inset: 0; }
.host :deep(.tryon-local), .host :deep(.tryon-remote) { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; }
.host :deep(video) { width: 100% !important; height: 100% !important; object-fit: var(--fit) !important; }
.host :deep(.tryon-remote) { visibility: hidden; }
.live:not(.raw) .host.has-result :deep(.tryon-remote) { visibility: visible; animation: develop .7s ease-out; }
.live:not(.raw) .host.has-result :deep(.tryon-local) { visibility: hidden; }
@keyframes develop { from { filter: blur(18px) brightness(1.5); } }
.touch { position: absolute; inset: 0; touch-action: none; }
button { padding: 0; font: inherit; color: inherit; background: none; border: 0; }
button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
button:disabled { opacity: .45; }
.ui { transition: opacity .2s, visibility .2s; }
.quiet .ui { opacity: 0; visibility: hidden; }
header { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left)); pointer-events: none; }
header > * { pointer-events: auto; }
.tool { display: grid; place-items: center; width: 44px; height: 44px; background: #1111118c; border-radius: 14px; }
.tool[aria-pressed='true'] { color: #111; background: #fff; }
.tools { display: grid; gap: 8px; }
.time { position: relative; display: grid; place-items: center; min-width: 116px; height: 36px; margin-top: 4px; padding: 0 14px; overflow: hidden; font-size: 15px; font-variant-numeric: tabular-nums; background: #1111118c; border-radius: 12px; }
.time i { position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: #fff; transform-origin: 0 50%; transition: transform .3s linear; }
.time.low, .recording .time { background: #c7253a; }
.banner { position: absolute; top: 24%; left: 50%; max-width: 86%; padding: 6px 18px; font-size: 32px; line-height: 1.25; font-weight: 800; text-align: center; color: #111; background: #fff; border-radius: 14px; transform: translateX(-50%); pointer-events: none; }
.banner.plain { font-size: 18px; top: auto; bottom: 200px; }
.bottom { position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 0 max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); pointer-events: none; }
.bottom > * { pointer-events: auto; }
.notice { display: flex; align-items: center; gap: 10px; max-width: min(100%, 460px); padding: 12px 16px; font-size: 15px; line-height: 1.45; background: #111111b8; border-radius: 16px; }
.notice.tip { flex-direction: column; gap: 2px; text-align: center; color: #111; background: #fff; pointer-events: none; }
.notice.tip strong { font-size: 20px; }
.notice.bad { background: #a51d30; }
.notice.bad button { flex: none; display: grid; place-items: center; width: 44px; height: 44px; margin: -10px -12px -10px 0; }
.tray { width: 100%; max-width: 640px; padding: 6px 0 12px; background: #111111c7; border-radius: 22px; backdrop-filter: blur(14px); }
.tray nav { display: flex; gap: 20px; padding: 0 18px; overflow-x: auto; scrollbar-width: none; }
.tray nav button { flex: none; height: 44px; font-size: 14px; color: #d0d0d0; }
.tray nav button[aria-pressed='true'] { font-weight: 700; color: #fff; }
.row { position: relative; display: flex; gap: 12px; padding: 4px 18px; overflow-x: auto; scrollbar-width: none; }
.row::-webkit-scrollbar, .tray nav::-webkit-scrollbar { display: none; }
.row button { flex: none; width: 66px; font-size: 13px; line-height: 1.3; }
.row i { position: relative; display: block; width: 60px; height: 74px; margin: 3px auto 6px; overflow: hidden; border-radius: 30px 30px 11px 11px; }
.row [aria-pressed='true'] i { box-shadow: 0 0 0 3px #fff; }
.row span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.deck { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; width: 100%; max-width: 420px; }
.corner { justify-self: center; width: 64px; font-size: 13px; line-height: 1.3; text-shadow: 0 1px 3px #000a; }
.corner i { position: relative; display: grid; place-items: center; width: 50px; height: 50px; margin: 0 auto 4px; overflow: hidden; background: #1111118c; border-radius: 14px; box-shadow: 0 0 0 2px #fff; }
.corner.arch i { height: 60px; border-radius: 25px 25px 10px 10px; }
.corner img, .corner video { width: 100%; height: 100%; object-fit: cover; }
.corner.busy i { animation: breathe .8s ease-in-out infinite alternate; }
@keyframes breathe { to { opacity: .4; } }
.shutter { position: relative; width: 82px; height: 82px; border: 5px solid #fff; border-radius: 50%; touch-action: manipulation; user-select: none; -webkit-touch-callout: none; }
.shutter b { position: absolute; inset: 4px; display: grid; place-items: center; font-size: 17px; font-weight: 800; color: #111; background: #fff; border-radius: 50%; transition: transform .12s; }
.shutter:active b { transform: scale(.9); }
.shutter.starting, .shutter.queued { border-color: #ffffff59; }
.shutter.starting b, .shutter.queued b { color: #fff; background: #1111118c; }
.shutter.starting::after, .shutter.queued::after { content: ''; position: absolute; inset: -5px; border: 5px solid transparent; border-top-color: #fff; border-radius: 50%; animation: spin 1s linear infinite; }
.shutter.recording b { color: #fff; background: #d92c43; }
@keyframes spin { to { transform: rotate(1turn); } }
.hint { min-height: 1.5em; font-size: 13px; line-height: 1.5; text-align: center; text-shadow: 0 1px 3px #000c; pointer-events: none; }
.pop-enter-active { animation: land .4s cubic-bezier(.3, 1.45, .45, 1); } .pop-leave-active { transition: opacity .25s; } .pop-leave-to { opacity: 0; }
@keyframes land { from { opacity: 0; transform: translateX(-50%) scale(.7) rotate(-3deg); } }
.rise-enter-active, .rise-leave-active { transition: opacity .2s, transform .25s cubic-bezier(.22, 1, .36, 1); } .rise-enter-from, .rise-leave-to { opacity: 0; transform: translateY(16px); }
/* 矮屏：快门一列移到右边，画面留给人。 */
@media (max-height: 560px) and (orientation: landscape) {
  header { right: 108px; } .tools { grid-auto-flow: column; }
  .bottom { top: 0; padding-top: 10px; align-items: flex-end; justify-content: center; }
  .deck { grid-template: auto auto auto / auto; gap: 12px; width: 92px; justify-items: center; order: 2; }
  .hint { display: none; } .shutter { width: 70px; height: 70px; }
  .tray, .notice { position: absolute; left: 12px; right: 116px; bottom: 12px; width: auto; }
  .banner { font-size: 24px; }
}
@media (prefers-reduced-motion: reduce) { *, *::after { animation: none !important; transition: none !important; } }
</style>
