<script setup lang="ts">
/**
 * 百变魔镜的镜头界面：和对镜试衣（/try-on）是同一套，样式直接用 tryon/stage.css、快门用 TryOnShutter，只是“选衣服”换成“选玩法”。
 * 按钮是原生 button（不用组件库）；类名里的 ant-btn 只为命中共用样式里的选择器，不带组件库样式。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import PlayFace from './PlayFace.vue'
import TryOnShutter from '../tryon/TryOnShutter.vue'
import { neighbor, playTime, type Play, type PlayCategory } from './plays'
import type { MirrorPhase } from './session'
import type { Media } from '../tryon/api'
import { mediaUrl } from '../services/urls'
import type { ConnectionDiagnostic } from '../tryon/diagnostic'
import { describeProbe, probeNetwork, sdkQualityLabel, type NetworkProbe } from '../tryon/network'
import { apiUrl } from '../services/urls'
import { ASPECTS, CAMERA_LAYOUT_QUERY, autoFit, cornerPosition, pipSize, shutterIntent, swipeDirection, type AspectValue, type CaptureMode, type Fit, type TryOnPhase } from '../tryon/stage'

const props = defineProps<{ plays: Play[]; categories: PlayCategory[]; play: Play; phase: MirrorPhase; remaining: number; share: number; waiting: number; ratio: number; changing: boolean; error: string; recording: boolean; recorded: number; recordLimit: number; saving: boolean; last?: Media; aspect: AspectValue; diagnostic: () => ConnectionDiagnostic | undefined; canStart: boolean; charge: boolean; note: string }>()
const emit = defineEmits<{ aspect: [value: AspectValue]; shut: []; pick: [play: Play]; back: []; open: []; charge: []; start: []; cancel: []; flip: []; photo: []; record: []; stopRecord: []; shots: []; dismiss: [] }>()
const root = ref<HTMLElement>(), host = ref<HTMLElement>(), topbar = ref<HTMLElement>(), dock = ref<HTMLElement>(), list = ref<HTMLElement>()
defineExpose({ host })

const PHASE: Record<MirrorPhase, TryOnPhase> = { closed: 'cover', opening: 'cover', preview: 'preview', starting: 'connecting', queued: 'queued', offered: 'offered', live: 'live', stopping: 'stopping' }
const phase = computed<TryOnPhase>(() => props.recording ? 'recording' : PHASE[props.phase])
const cover = computed(() => phase.value === 'cover'), live = computed(() => phase.value === 'live' || phase.value === 'recording')
const mode = ref<CaptureMode>('拍照')
const intent = computed(() => shutterIntent(phase.value, mode.value, true, props.canStart))
const shutterLabel = computed(() => ({ disabled: props.note || '现在不能开始', open: '打开相机预览', pick: '', start: '开始变', accept: `开始变，还剩 ${props.waiting} 秒`, cancel: '取消', wait: '正在结束', photo: '拍照', record: '开始录像', 'stop-record': '结束录像' }[intent.value]))
function press() {
  switch (intent.value) {
    case 'start': case 'accept': emit('start'); break
    case 'cancel': emit('cancel'); break
    case 'photo': emit('photo'); break
    case 'record': emit('record'); break
    case 'stop-record': emit('stopRecord'); break
  }
}
const status = computed(() => {
  switch (phase.value) {
    case 'preview': return '相机预览 · 不计时'
    case 'connecting': return '正在变，请站在画面里'
    case 'queued': return `排队中 · ${props.waiting} 秒`
    case 'offered': return `轮到你了 · ${props.waiting} 秒`
    case 'live': case 'recording': return `变身中 · 还剩 ${playTime(props.remaining)}`
    case 'stopping': return '正在结束'
    default: return '百变魔镜'
  }
})
const hint = computed(() => {
  switch (phase.value) {
    case 'preview': return `${props.play.hint}。准备好就点“开始”。${props.canStart ? '' : props.note}`
    case 'connecting': return '第一次出画面要等几秒。'
    case 'queued': return '前面还有人，排队不计时。'
    case 'offered': return '点“开始”接上，超时名额会让给别人。'
    case 'live': return props.changing ? `正在换成${props.play.name}` : swapped.value ? '正在看原来的样子，拍下的还是变过的。' : `${props.play.hint}。左右滑也能换玩法。`
    case 'recording': return `录像 ${Math.floor(props.recorded)} 秒，再点一下结束。`
    default: return props.note
  }
})

// 玩法列表：电脑在左侧，手机在快门上方；开始变之后手机上自动收起，把画面让出来。
const narrow = ref(matchMedia(CAMERA_LAYOUT_QUERY).matches), picking = ref(true)
watch(live, on => { swapped.value = false; mode.value = '拍照'; if (narrow.value) picking.value = !on })
const groups = computed(() => props.categories.map(c => ({ ...c, items: props.plays.filter(p => p.category === c.key) })).filter(g => g.items.length))
const group = ref(props.play.category)
watch(() => props.play.id, async () => { group.value = props.play.category; await nextTick(); reveal() })
const shown = computed(() => groups.value.find(g => g.key === group.value)?.items ?? props.plays)
const locked = computed(() => !['cover', 'preview', 'live'].includes(phase.value) || props.phase === 'opening')
function reveal() { list.value?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }

// 画面：铺满或看全、原画小窗。和对镜试衣同一套计算。
const size = ref({ width: innerWidth, height: innerHeight }), insets = ref({ top: 72, bottom: 200 })
const fitChoice = ref<Fit>(), swapped = ref(false)
const fit = computed<Fit>(() => fitChoice.value ?? (props.ratio ? autoFit(size.value.width, size.value.height, props.ratio) : 'cover'))
const pip = computed(() => pipSize(size.value, props.ratio || 9 / 16, narrow.value))
const stageStyle = computed(() => {
  const at = cornerPosition('top-right', size.value, pip.value, { ...insets.value, left: 12, right: 12 })
  return { '--pip-x': `${at.x}px`, '--pip-y': `${at.y}px`, '--pip-w': `${pip.value.width}px`, '--pip-h': `${pip.value.height}px` }
})
function measure() {
  narrow.value = matchMedia(CAMERA_LAYOUT_QUERY).matches
  const box = root.value?.getBoundingClientRect(), bar = topbar.value?.getBoundingClientRect(), controls = dock.value?.getBoundingClientRect()
  if (!box || !bar || !controls) return
  size.value = { width: box.width, height: box.height }
  insets.value = { top: Math.round(bar.bottom - box.top) + 4, bottom: controls.height > box.height * .7 ? 12 : Math.round(box.bottom - controls.top) + 8 }
}
let down: { x: number; y: number } | undefined
function release(e: PointerEvent) {
  if (!down) return
  const way = swipeDirection(e.clientX - down.x, e.clientY - down.y); down = undefined
  if (panel.value) { panel.value = ''; return }
  if (!way || locked.value || props.recording) return
  const next = neighbor(props.plays, props.play.id, way === 'left' ? 1 : -1)
  if (next) emit('pick', next)
}
// 右上角工具栏：和对镜试衣同样的一排；手机上只留最常用的，其余进“更多”。
const pipOpen = ref(true), clean = ref(false), panel = ref<'' | 'aspect' | 'network' | 'info' | 'more'>('')
const probe = ref<NetworkProbe>(), probing = ref(false), links = ref<{ label: string; text: string }[]>([])
let linkTimer = 0
function readLinks() {
  const d = live.value ? props.diagnostic() : undefined
  links.value = d ? [['上传', d.uplink], ['接收', d.downlink]].flatMap(([label, q]) => q ? [{ label: label!, text: sdkQualityLabel[q as keyof typeof sdkQualityLabel] || q }] : []) : []
}
async function check(force = false) {
  if (probing.value || !force && probe.value && Date.now() - probe.value.at < 30_000) return
  probing.value = true
  try { probe.value = await probeNetwork(apiUrl('/api/health')) } finally { probing.value = false }
}
function toggle(name: typeof panel.value) { panel.value = panel.value === name ? '' : name }
watch(panel, name => { clearInterval(linkTimer); if (name !== 'network' && name !== 'more') return; void check(); readLinks(); linkTimer = window.setInterval(readLinks, 1000) })
function togglePip() { pipOpen.value = !pipOpen.value; if (!pipOpen.value) swapped.value = false }
const beforeStart = computed(() => props.phase === 'closed' || props.phase === 'preview')
const canShut = computed(() => !cover.value && !props.recording && phase.value !== 'stopping')
const keys = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { if (panel.value) panel.value = ''; else clean.value = false } }
watch(cover, () => { panel.value = ''; clean.value = false })
const full = ref(false), canFull = Boolean(document.fullscreenEnabled)
async function toggleFull() { try { if (document.fullscreenElement) await document.exitFullscreen(); else await root.value?.requestFullscreen() } catch { /* 全屏只是增强 */ } }
const fullChanged = () => { full.value = document.fullscreenElement === root.value }
function toggleFit() { fitChoice.value = fit.value === 'cover' ? 'contain' : 'cover' }
let watcher: ResizeObserver | undefined
onMounted(() => { watcher = new ResizeObserver(measure); for (const el of [root.value, dock.value]) if (el) watcher.observe(el); document.addEventListener('fullscreenchange', fullChanged); window.addEventListener('keydown', keys); reveal() })
onBeforeUnmount(() => { clearInterval(linkTimer); window.removeEventListener('keydown', keys); watcher?.disconnect(); document.removeEventListener('fullscreenchange', fullChanged); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}) })
</script>

<template>
  <section class="tryon-page mirror" :class="[`phase-${phase}`, { 'is-clean': clean }]">
    <div class="tryon-body"><div class="tryon-stage-area">
      <div ref="root" class="tryon-stage" :class="[`fit-${fit}`, { 'is-pip': live, 'is-swapped': swapped, 'pip-off': !pipOpen, 'is-working': phase === 'connecting' || phase === 'queued', 'camera-on': !cover, 'is-cover': cover }]" :style="stageStyle">
        <div ref="host" class="tryon-video-host" aria-label="镜头画面"></div>
        <div v-if="!cover" class="tryon-gesture" aria-hidden="true" @pointerdown="down = { x: $event.clientX, y: $event.clientY }" @pointerup="release" @pointercancel="down = undefined"></div>
        <div class="tryon-viewfinder" aria-hidden="true"><i></i><i></i><i></i><i></i><span class="tryon-scan"></span></div>
        <button v-if="live && pipOpen" type="button" class="tryon-pip-hit ant-btn" :aria-label="swapped ? '看变过的' : '看原来的样子'" @click="swapped = !swapped"><span class="tryon-pip-tag">{{ swapped ? '看变过的' : '看原样' }}</span></button>

        <div v-if="cover" class="tryon-stage-cover">
          <span class="tryon-cover-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
          <div class="tryon-cover-body">
            <div class="cover-art"><PlayFace :key="play.id" :play="play" /></div>
            <h2>{{ play.name }}</h2>
            <p>{{ play.hint }}<template v-if="play.preview">（未上架，仅管理员可见）</template></p>
            <div class="tryon-cover-actions">
              <button v-if="charge" type="button" class="main" @click="emit('charge')">充值点数</button>
              <button v-else type="button" class="main" :disabled="!canStart || props.phase === 'opening'" @click="emit('open')"><MIcon name="camera" :size="20" />{{ props.phase === 'opening' ? '正在打开相机' : '打开相机' }}</button>
              <button type="button" @click="emit('shots')"><MIcon name="photo" :size="20" />我拍的</button>
            </div>
          </div>
        </div>

        <header ref="topbar" class="tryon-topbar">
          <button type="button" class="camera-tool ant-btn" aria-label="返回" @click="emit('back')"><MIcon name="back" /></button>
          <div v-if="!narrow || !live" class="tryon-status" :class="{ live, waiting: ['connecting', 'queued', 'offered', 'stopping'].includes(phase) }"><i></i><span>{{ status }}</span></div>
          <div v-else class="tryon-timer" :class="remaining <= 20 ? 'is-urgent' : remaining <= 60 ? 'is-low' : 'is-ok'" role="timer" :aria-label="`还剩 ${playTime(remaining)}`"><span>{{ playTime(remaining) }}</span><b aria-hidden="true"><em :style="{ transform: `scaleX(${share})` }"></em></b></div>
          <div class="tryon-tools">
            <button v-if="live" type="button" class="tool" :aria-pressed="pipOpen" @click="togglePip"><MIcon name="eye" :size="20" /><small>{{ pipOpen ? '关小窗' : '开小窗' }}</small></button>
            <template v-if="!narrow && !clean">
              <button v-if="beforeStart" type="button" class="tool" :aria-expanded="panel === 'aspect'" @click="toggle('aspect')"><MIcon name="ratio" :size="20" /><small>{{ aspect }}</small></button>
              <button v-if="!cover" type="button" class="tool" @click="toggleFit"><MIcon name="fit" :size="20" /><small>{{ fit === 'cover' ? '看完整' : '铺满' }}</small></button>
              <button v-if="canFull && !cover" type="button" class="tool" @click="toggleFull"><MIcon name="full" :size="20" /><small>{{ full ? '退出全屏' : '全屏' }}</small></button>
              <button v-if="!cover" type="button" class="tool" :disabled="!canShut" @click="emit('shut')"><MIcon name="power" :size="20" /><small>关相机</small></button>
              <button type="button" class="tool" :aria-expanded="panel === 'network'" @click="toggle('network')"><MIcon name="wifi" :size="20" /><small>网络</small></button>
              <button type="button" class="tool" :aria-expanded="panel === 'info'" @click="toggle('info')"><MIcon name="info" :size="20" /><small>说明</small></button>
            </template>
            <button v-if="!cover" type="button" class="tool" :aria-pressed="clean" @click="clean = !clean; panel = ''"><MIcon name="hide" :size="20" /><small>{{ clean ? '显示界面' : '隐藏界面' }}</small></button>
            <button v-if="narrow && !clean" type="button" class="tool" :aria-expanded="panel === 'more'" @click="toggle('more')"><MIcon name="more" :size="20" /><small>更多</small></button>
          </div>
          <section v-if="panel" class="panel" aria-label="镜头设置">
            <template v-if="(panel === 'aspect' || panel === 'more') && beforeStart"><h3>画面比例</h3><div class="choices"><button v-for="a in ASPECTS" :key="a.value" type="button" :aria-pressed="aspect === a.value" @click="fitChoice = undefined; emit('aspect', a.value)">{{ a.value }}</button></div><p>拍全身用 9:16 或 3:4，开始后不能再换。</p></template>
            <div v-if="panel === 'more' && !cover" class="choices"><button type="button" @click="toggleFit">{{ fit === 'cover' ? '看完整画面' : '铺满屏幕' }}</button><button type="button" :disabled="!canShut" @click="emit('shut')">关闭相机</button></div>
            <template v-if="panel === 'network' || panel === 'more'"><h3>连接状态</h3><p>到鱼搭：{{ probing ? '检测中' : probe ? describeProbe(probe) : '还没检测' }}</p><p v-for="l in links" :key="l.label">实时画面{{ l.label }}：{{ l.text }}</p><button type="button" class="again" :disabled="probing" @click="check(true)">重新检测</button></template>
            <template v-if="panel === 'info' || panel === 'more'"><h3>说明</h3><p>打开相机只在本机预览，不计时。点“开始”后，画面会发给实时生成服务，连接后计时。切到后台会自动结束。</p><p>录像的声音只在本机混进录像里。{{ note }}</p></template>
          </section>
        </header>

        <div v-if="recording" class="tryon-recording-status" role="status"><i></i>REC {{ Math.floor(recorded) }} 秒</div>

        <aside v-if="!narrow" class="tryon-rail-slot">
          <section v-if="picking" class="rail" aria-label="选玩法">
            <header><strong>选玩法</strong><button type="button" @click="picking = false">收起</button></header>
            <nav aria-label="玩法分类"><button v-for="g in groups" :key="g.key" type="button" :aria-pressed="g.key === group" @click="group = g.key">{{ g.name }}</button></nav>
            <div ref="list" class="plays"><button v-for="p in shown" :key="p.id" type="button" class="play" :aria-pressed="p.id === play.id" :disabled="locked || recording" @click="emit('pick', p)"><i><PlayFace :play="p" thumb /></i><span>{{ p.name }}</span></button></div>
          </section>
          <button v-else type="button" class="word solid" @click="picking = true"><MIcon name="photo" :size="20" />选玩法</button>
        </aside>

        <div ref="dock" class="tryon-dock">
          <div class="tryon-notice-area" aria-live="polite">
            <div v-if="error" class="tryon-notice is-error" role="alert"><p>{{ error }}</p><button type="button" class="text" @click="emit('dismiss')">知道了</button></div>
            <p v-else class="tryon-start-hint">{{ hint }}</p>
          </div>
          <section v-if="narrow && picking && !recording" class="sheet" aria-label="选玩法">
            <nav aria-label="玩法分类"><button v-for="g in groups" :key="g.key" type="button" :aria-pressed="g.key === group" @click="group = g.key">{{ g.name }}</button></nav>
            <div ref="list" class="plays"><button v-for="p in shown" :key="p.id" type="button" class="play" :aria-pressed="p.id === play.id" :disabled="locked" @click="emit('pick', p)"><i><PlayFace :play="p" thumb /></i><span>{{ p.name }}</span></button></div>
          </section>
          <div class="tryon-controls">
            <div class="tryon-selection-row">
              <button v-if="narrow && !cover" type="button" class="tryon-current ant-btn" :aria-expanded="picking" :disabled="recording" @click="picking = !picking"><span class="tryon-current-image thumb"><PlayFace :play="play" thumb /></span><span class="tryon-current-copy"><strong>{{ play.name }}</strong><small>{{ picking ? '点这里收起玩法' : '点这里换玩法' }}</small></span></button>
              <button v-if="live || phase === 'offered'" type="button" class="tryon-end ant-btn" @click="emit('cancel')">{{ phase === 'offered' ? '放弃' : '结束' }}</button>
            </div>
            <div class="tryon-mode"><div class="seg" role="group" aria-label="拍摄方式"><button v-for="m in (['拍照', '录像'] as const)" :key="m" type="button" :aria-pressed="mode === m" :disabled="recording || saving" @click="mode = m">{{ m }}</button></div></div>
            <div class="tryon-slot-history"><button type="button" class="tryon-history-thumb ant-btn" aria-label="我拍的" :disabled="recording" @click="emit('shots')"><img v-if="last?.type === 'PHOTO'" :src="mediaUrl(last.url)" alt="" /><video v-else-if="last" :src="mediaUrl(last.url)" muted playsinline preload="metadata" /><MIcon v-else name="photo" /></button><small class="tryon-slot-label">我拍的</small></div>
            <TryOnShutter class="tryon-slot-shutter" :intent="intent" :label="shutterLabel" :text="intent === 'start' ? '开始' : intent === 'accept' ? String(waiting) : undefined" :progress="intent === 'stop-record' ? recorded / recordLimit : undefined" :busy="saving" @press="press" />
            <div class="tryon-slot-flip"><button type="button" class="tryon-flip ant-btn" aria-label="切换前后摄像头" :disabled="recording || !['preview', 'live'].includes(phase)" @click="emit('flip')"><MIcon name="flip" /></button><small class="tryon-slot-label">翻转</small></div>
          </div>
        </div>
      </div>
    </div></div>
  </section>
</template>

<style scoped src="../tryon/stage.css"></style>
<style scoped>
button { padding: 0; font: inherit; color: inherit; background: none; border: 0; }
button:disabled { opacity: .5; }
.tryon-stage :is(.tryon-flip, .tryon-history-thumb) { display: grid; place-items: center; border-radius: 50%; }
.tryon-stage .tryon-history-thumb { border-radius: 12px; }
.tryon-history-thumb video { width: 100%; height: 100%; object-fit: cover; }
.camera-tool { display: grid; place-items: center; border-radius: 10px; }
.tryon-tools { gap: 2px; }
.tool { display: grid; justify-items: center; align-content: center; gap: 2px; min-width: 52px; height: 48px; padding: 0 4px; color: var(--cam-fg); border-radius: 10px; }
.tool small { font-size: 12px; line-height: 1.3; white-space: nowrap; }
.tool:hover, .tool[aria-expanded='true'] { background: var(--cam-glass); }
.panel { position: absolute; top: 100%; right: 10px; display: grid; gap: 8px; width: min(320px, calc(100vw - 20px)); max-height: 60dvh; padding: 16px; overflow-y: auto; color: var(--ink); background: var(--surface); border-radius: 16px; box-shadow: 0 10px 30px #0003; }
.panel h3 { font-size: 14px; font-weight: 600; } .panel p { font-size: 13px; line-height: 1.6; color: var(--muted-strong); }
.choices { display: flex; flex-wrap: wrap; gap: 6px; }
.choices button, .panel .again { height: 38px; padding: 0 12px; font-size: 13px; background: var(--surface-alt); border-radius: 10px; }
.choices button[aria-pressed='true'] { color: var(--action-fg); background: var(--ink); }
.panel .again { justify-self: start; }
.is-clean .sheet { display: none; }
.word { display: flex; align-items: center; gap: 6px; height: 40px; padding: 0 12px; font-size: 13px; color: var(--cam-fg); background: var(--cam-pill); border-radius: 12px; }
.word.solid { color: var(--ink); background: var(--overlay); box-shadow: 0 0 0 1px var(--line); }
.tryon-end { padding: 0 20px; font-size: 14px; font-weight: 600; color: #c7253a; background: #fff; border-radius: 22px; }
.text { min-height: 36px; padding: 0 12px; font-size: 14px; font-weight: 600; }
.seg { display: flex; pointer-events: auto; }
.seg button { min-width: 56px; height: 34px; padding: 0 14px; font-size: 13px; color: #ffffffd9; border-radius: 10px; }
.seg button[aria-pressed='true'] { color: #17211c; background: #fff; }
.cover-art { position: relative; height: min(38dvh, 340px); aspect-ratio: 3 / 4; overflow: hidden; border-radius: 16px; }
.tryon-cover-actions button { display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 22px; font-size: 15px; background: var(--surface); border-radius: 12px; box-shadow: 0 0 0 1px var(--line); }
.tryon-cover-actions .main { color: var(--action-fg); background: var(--ink); box-shadow: none; }
.rail { display: flex; flex-direction: column; gap: 10px; width: 232px; max-height: 100%; padding: 14px; color: var(--ink); background: var(--overlay); border: 1px solid var(--line); border-radius: var(--radius-lg); backdrop-filter: blur(14px); }
.rail header { display: flex; align-items: center; justify-content: space-between; font-size: 14px; }
.rail header button { height: 32px; padding: 0 6px; font-size: 13px; color: var(--muted-strong); }
nav { display: flex; flex-wrap: wrap; gap: 6px; }
nav button { height: 34px; padding: 0 10px; font-size: 13px; color: var(--muted-strong); background: var(--surface-alt); border-radius: 10px; }
nav button[aria-pressed='true'] { color: var(--action-fg); background: var(--ink); }
.plays { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 8px; min-height: 0; padding: 3px; overflow-y: auto; }
.play { min-width: 0; font-size: 12px; line-height: 1.35; }
.play i { position: relative; display: block; aspect-ratio: 5 / 6; margin-bottom: 5px; overflow: hidden; border-radius: 12px; }
.play span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.play[aria-pressed='true'] { font-weight: 700; }
.play[aria-pressed='true'] i { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--ink); }
.sheet { display: flex; flex-direction: column; gap: 10px; padding: 12px; color: var(--ink); background: var(--overlay); border-radius: 18px; backdrop-filter: blur(14px); pointer-events: auto; }
.sheet nav { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
.sheet nav button { flex: none; height: 38px; padding: 0 13px; }
.sheet .plays { display: flex; overflow-x: auto; scrollbar-width: none; }
.sheet .play { flex: 0 0 64px; }
.thumb { position: relative; }
@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) { .cover-art { height: min(30dvh, 260px); } .is-cover .sheet { padding: 12px 0 0; background: none; } }
@media (max-height: 500px) { .cover-art { display: none; } }
</style>
