<script setup lang="ts">
/**
 * 百变魔镜（server 设计 2026-12-22）：选一个玩法，开镜头，马上变样。界面与对镜试衣（/try-on）是同一套，见 MirrorStage；控件全部自制，不用组件库。
 * 打开镜头只是本地预览，不计时；点“开始”才连接。提示词只在后台管理，这里不显示。
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MirrorStage from '../mirror/MirrorStage.vue'
import MirrorShots from '../mirror/MirrorShots.vue'
import { mirrorApi } from '../mirror/api'
import { playTime, type Play, type PlayList } from '../mirror/plays'
import { useMirrorSession } from '../mirror/session'
import TryOnSwitch from '../tryon/TryOnSwitch.vue'
import { goBack } from '../shell/goBack'
import { refreshTryOnAccess, tryOnAccess } from '../tryon/access'
import { useRealtimeOffer } from '../tryon/realtimeOffer'
import { CAMERA_LAYOUT_QUERY, aspectOf, defaultAspect, type AspectValue } from '../tryon/stage'
import { saveData } from '../tryon/network'
import { photo, startRecording, type Recorder } from '../tryon/recording'
import { tryOnApi, type Media } from '../tryon/api'
import { useBillingStore } from '../billing/store'
import { isNative, haptic } from '../services/native'
import { playSound } from '../services/sound'
import { track } from '../services/analytics'
import type { Tier } from '../services/modelTiers'

const PLAY_KEY = 'yuda.mirror.play', CONSENT_KEY = 'yuda.mirror.photo.v1'
const route = useRoute(), router = useRouter(), billing = useBillingStore()
const list = shallowRef<PlayList>(), loadError = ref(''), play = shallowRef<Play>()
const stage = ref<InstanceType<typeof MirrorStage>>(), host = computed(() => stage.value?.host)
let reported = false
const mirror = useMirrorSession(host, {
  ending: () => stage.value?.freeze(),
  live: () => { playSound('success'); haptic('success', 18); report('ready') },
  failed: e => { report('fail'); if ((e as { code?: string })?.code === 'TRYON_QUOTA_EXCEEDED' && offer.paid.value && !isNative()) billing.purchase = 'tryon' },
})
// 比例和对镜试衣共用同一份记忆，手机与电脑分开记。
const camera = matchMedia(CAMERA_LAYOUT_QUERY).matches, ASPECT_KEY = `yuda.tryon.aspect.${camera ? 'camera' : 'wide'}`
mirror.aspect.value = (() => { try { const saved = localStorage.getItem(ASPECT_KEY); if (saved && aspectOf(saved)) return saved as AspectValue } catch { /* 用默认 */ } return defaultAspect(camera) })()
async function setAspect(value: AspectValue) { await mirror.setAspect(value); if (aspect.value === value) try { localStorage.setItem(ASPECT_KEY, value) } catch { /* 只是偏好 */ } }
/** 空闲时先下载实时 SDK，点“打开相机”时不用再等。 */
function prewarm() {
  if (saveData() || !tryOnAccess.value?.enabled) return
  const run = () => { void import('@xmaxai/web-sdk').catch(() => {}); void import('agora-rtc-sdk-ng').catch(() => {}) }
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4000 }); else setTimeout(run, 1500)
}
const { aspect, phase, error, playing, changing, sizes, remaining, share, waiting, stage: startup, startedAt, front } = mirror, switching = mirror.switching
const offer = useRealtimeOffer(tryOnAccess, ref<Tier>('STANDARD'))
function report(result: 'ready' | 'fail') { if (reported) return; reported = true; track('mirror_result', { result }) }

const plays = computed(() => list.value?.items ?? [])
const note = computed(() => {
  if (!tryOnAccess.value) return ''
  if (!tryOnAccess.value.enabled) return '镜头功能还没有对你开放。'
  if (offer.needsPoints.value) return '今天的免费时间用完了。'
  if (!offer.ready.value) return offer.remaining.value <= 0 ? '今天的时间用完了，明天再来玩。' : '魔镜暂时在休息，稍后再来。'
  if (offer.remaining.value > 0) return `今天还能玩 ${playTime(offer.remaining.value)}，打开相机不计时，点“开始”才算`
  return `会使用点数${offer.price.value ? ` · ${offer.price.value}` : ''}`
})
const charge = computed(() => offer.needsPoints.value && !isNative())
const canGo = computed(() => charge.value || Boolean(tryOnAccess.value?.enabled && offer.ready.value))

async function load() {
  loadError.value = ''
  try {
    list.value = await mirrorApi.plays()
    let saved = ''
    try { saved = localStorage.getItem(PLAY_KEY) || '' } catch { /* 只是记住上次玩到哪 */ }
    play.value = plays.value.find(p => p.id === route.query.play) ?? plays.value.find(p => p.id === saved) ?? plays.value[0]
  } catch (e) { loadError.value = e instanceof Error ? e.message : '没有加载出来。' }
}
function choose(next: Play) { play.value = next; try { localStorage.setItem(PLAY_KEY, next.id) } catch { /* 同上 */ } }

// 用到本人照片的玩法，第一次先说清楚照片去哪、什么时候删。
const consent = ref<HTMLDialogElement>(); let answer: ((yes: boolean) => void) | undefined
function agreed() { try { return localStorage.getItem(CONSENT_KEY) === '1' } catch { return false } }
let agreedNow = false
async function allowed(target: Play): Promise<boolean> {
  if (!target.selfPhoto || agreedNow || agreed()) return true
  const yes = await new Promise<boolean>(resolve => { answer = resolve; consent.value?.showModal() })
  if (yes) { agreedNow = true; try { localStorage.setItem(CONSENT_KEY, '1') } catch { /* 这次有效，下次再问 */ } }
  return yes
}
function reply(yes: boolean) { answer?.(yes); answer = undefined; consent.value?.close() }

async function go() {
  await mirror.open(tryOnAccess.value)
}
async function start() {
  const target = play.value
  if (!target || !await allowed(target) || !['preview', 'offered'].includes(phase.value)) return
  if (phase.value === 'preview') { reported = false; track('mirror_start', { source: route.query.from === 'tryon' ? 'tryon' : route.query.play ? 'link' : 'hub', photo: target.selfPhoto }) }
  await mirror.start(target)
}
async function pick(next: Play) {
  if (next.id === play.value?.id) return
  if (phase.value !== 'live') { choose(next); return }
  if (!await allowed(next) || phase.value !== 'live') return
  choose(next)
  await mirror.change(next)
  // 没换成时让界面回到实际在用的玩法。
  if (phase.value === 'live' && playing.value && play.value?.id === next.id && playing.value.id !== next.id) choose(playing.value)
}

// 拍照与录像
const shots = ref<Media[]>([]), gallery = ref(false), flash = ref(0), recording = ref(false), recorded = ref(0), uploaded = ref(0), saving = ref(false), said = ref('')
let recorder: Recorder | undefined, sayTimer = 0
function say(text: string) { said.value = text; clearTimeout(sayTimer); sayTimer = window.setTimeout(() => { said.value = '' }, 2400) }
async function takePhoto() {
  const video = mirror.video(), s = mirror.session.value
  if (phase.value !== 'live' || !video || !s) return
  flash.value++; playSound('tick'); haptic('medium', 12)
  try { const blob = await photo(video); stage.value?.fly(blob); shots.value.unshift(await tryOnApi.photo(s.id, blob)); say('拍好了') } catch (e) { error.value = e instanceof Error ? e.message : '没有拍下来，再试一次。' }
}
async function record(silent = false) {
  const video = mirror.video(), s = mirror.session.value, cap = tryOnAccess.value
  if (phase.value !== 'live' || !video || !s || !cap || recording.value || saving.value) return
  saving.value = true; let mic: MediaStream | undefined
  try {
    if (!silent) try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }) } catch { micDialog.value?.showModal(); return }
    const track = mic?.getAudioTracks()[0]
    if (track) track.onended = () => { if (recording.value) { error.value = '麦克风断开了，这一段已经保存。'; void stopRecord(true) } }
    if (phase.value !== 'live') { mic?.getTracks().forEach(t => t.stop()); return }
    const next = await startRecording(video, s.id, cap.limits, mic, (seconds, bytes) => { recorded.value = seconds; uploaded.value = bytes }, () => { void stopRecord() }, e => { error.value = e.message; void stopRecord(true) }, 'AI 生成')
    recorded.value = 0; recorder = next; recording.value = true
    if (phase.value !== 'live') void stopRecord(true)
  } catch (e) { mic?.getTracks().forEach(t => t.stop()); error.value = e instanceof Error ? e.message : '现在录不了，稍后再试。' }
  finally { saving.value = false }
}
async function stopRecord(interrupted = false) {
  const current = recorder
  if (!current) return
  recorder = undefined; recording.value = false; saving.value = true
  try { shots.value.unshift(await current.stop(interrupted)); say('录好了') }
  catch (e) { error.value = e instanceof Error ? e.message : '录像没有保存好。' }
  finally { saving.value = false }
}
watch(phase, (now, before) => { if (before === 'live' && now !== 'live') void stopRecord(true) }, { flush: 'sync' })

/** 看照片时不需要继续计时，先结束。 */
async function openShots() { if (mirror.session.value) await mirror.stop(); gallery.value = true }
async function absent() { await mirror.stop(); error.value = '画面里一直没有人，已经自动结束，以免继续计时。' }
const micDialog = ref<HTMLDialogElement>()
function micReply(silent: boolean) { micDialog.value?.close(); void record(silent) }
async function cancel() { await mirror.stop() }
onMounted(async () => { void load(); if (!tryOnAccess.value) await refreshTryOnAccess(); prewarm(); void mirror.recover() })
onBeforeUnmount(() => { clearTimeout(sayTimer); void stopRecord(true) })
</script>

<template>
  <div class="mirror-page">
    <MirrorStage v-if="play && list" ref="stage" :plays="plays" :categories="list.categories" :play="play" :phase="phase" :remaining="remaining" :share="share" :waiting="waiting" :sizes="sizes" :startup-stage="startup" :started-at="startedAt" :front="front" :uploaded="uploaded" :changing="changing" :error="error" :recording="recording" :recorded="recorded" :record-limit="tryOnAccess?.limits.recordingSeconds || 60" :saving="saving" :last="shots[0]" :can-start="canGo && !charge" :charge="charge" :note="note" :aspect="aspect" :stats="mirror.stats" :set-quality="mirror.setQuality" :local-video="mirror.localVideo" :result-video="mirror.video"
      @pick="pick" @aspect="setAspect" @absent="absent" @say="say" @shut="mirror.close" @back="goBack(router, '/fitting')" @open="go" @charge="billing.purchase = 'tryon'" @start="start" @cancel="cancel" @flip="mirror.flip" @photo="takePhoto" @record="record()" @stop-record="stopRecord()" @shots="openShots" @dismiss="error = ''">
      <TryOnSwitch :state="switching.state.value" :stalled="switching.stalled.value" :now="switching.now.value" @retry="mirror.resend" />
    </MirrorStage>
    <div v-else class="blank">
      <button type="button" class="leave" @click="goBack(router, '/fitting')">返回</button>
      <template v-if="loadError"><h1>魔镜没有打开</h1><p>{{ loadError }}</p><button type="button" class="again" @click="load">再试一次</button></template>
      <template v-else-if="list"><h1>魔镜还在准备</h1><p>玩法很快就来，过几天再来看看。</p></template>
      <p v-else role="status">正在打开魔镜</p>
    </div>

    <i v-if="flash" :key="flash" class="flash" aria-hidden="true" />
    <Transition name="say"><p v-if="said" class="said" role="status">{{ said }}</p></Transition>
    <MirrorShots v-if="gallery" :fresh="shots" @close="gallery = false" @removed="id => shots = shots.filter(m => m.id !== id)" />
    <dialog ref="consent" class="consent" aria-labelledby="mirror-consent" @cancel="reply(false)">
      <h2 id="mirror-consent">需要拍一张你的照片</h2>
      <p>这个玩法会在开始时拍一张镜头里的画面，发给实时生成服务，让变出来的脸更像你。</p>
      <p>我们保存的这张照片 1 小时后过期并删除，不会用在别的地方。</p>
      <div><button type="button" class="no" @click="reply(false)">不用了</button><button type="button" class="yes" @click="reply(true)">同意，继续</button></div>
    </dialog>
    <dialog ref="micDialog" class="consent" aria-labelledby="mirror-mic">
      <h2 id="mirror-mic">用不了麦克风</h2><p>可以在浏览器设置里允许使用麦克风再试，也可以先录没有声音的。</p>
      <div><button type="button" class="no" @click="micReply(false)">再试一次</button><button type="button" class="yes" @click="micReply(true)">录无声的</button></div>
    </dialog>
  </div>
</template>

<style scoped>
.mirror-page { position: relative; min-height: 100dvh; }
button { font: inherit; border: 0; }
.blank { position: absolute; inset: 0; display: grid; align-content: center; justify-items: center; gap: 12px; padding: 24px; text-align: center; color: var(--ink); background: var(--paper); }
.leave { position: absolute; top: max(10px, env(safe-area-inset-top)); left: 16px; height: 44px; padding: 0 8px; color: inherit; background: none; }
.again { height: 48px; padding: 0 24px; font-weight: 700; color: var(--action-fg); background: var(--ink); border-radius: 14px; }
.flash { position: fixed; z-index: 50; inset: 0; background: #fff; opacity: 0; pointer-events: none; animation: flash .35s ease-out; }
@keyframes flash { from { opacity: .9; } }
.said { position: fixed; z-index: 51; top: max(72px, calc(env(safe-area-inset-top) + 64px)); left: 50%; padding: 8px 16px; font-size: 15px; color: #fff; background: #111111d9; border-radius: 12px; transform: translateX(-50%); pointer-events: none; }
.say-enter-active, .say-leave-active { transition: opacity .2s; } .say-enter-from, .say-leave-to { opacity: 0; }
.consent { width: min(400px, calc(100vw - 32px)); padding: 24px; color: #111; background: #fff; border: 0; border-radius: 22px; }
.consent::backdrop { background: #0009; }
.consent h2 { font-size: 22px; font-weight: 800; }
.consent p { margin-top: 10px; font-size: 15px; line-height: 1.6; color: #444; }
.consent div { display: grid; grid-template-columns: 1fr 1.4fr; gap: 10px; margin-top: 22px; }
.consent button { height: 50px; font-weight: 700; border-radius: 14px; }
.no { color: #111; background: #efefef; } .yes { color: #fff; background: #111; }
@media (prefers-reduced-motion: reduce) { .flash { animation: none; } }
</style>
