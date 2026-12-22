<script setup lang="ts">
/**
 * 百变魔镜（server 设计 2026-12-22）：选一个玩法，开镜头，马上变样。全屏页面，外壳的顶栏和导航不显示；控件全部自制，不用组件库。
 * 打开镜头只是本地预览，不计时；点“开始”才连接。提示词只在后台管理，这里不显示。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MirrorHub from '../mirror/MirrorHub.vue'
import MirrorStage from '../mirror/MirrorStage.vue'
import MirrorShots from '../mirror/MirrorShots.vue'
import { mirrorApi } from '../mirror/api'
import { playTime, type Play, type PlayList } from '../mirror/plays'
import { useMirrorSession } from '../mirror/session'
import { goBack } from '../shell/goBack'
import { refreshTryOnAccess, tryOnAccess } from '../tryon/access'
import { useRealtimeOffer } from '../tryon/realtimeOffer'
import { CAMERA_LAYOUT_QUERY } from '../tryon/stage'
import { photo, startRecording, type Recorder } from '../tryon/recording'
import { tryOnApi, type Media } from '../tryon/api'
import { useBillingStore } from '../billing/store'
import { isNative, haptic } from '../services/native'
import { playSound } from '../services/sound'
import { track } from '../services/analytics'
import type { Tier } from '../services/modelTiers'

const PLAY_KEY = 'yuda.mirror.play', CONSENT_KEY = 'yuda.mirror.photo.v1'
const route = useRoute(), router = useRouter(), billing = useBillingStore()
const list = shallowRef<PlayList>(), loadError = ref(''), play = shallowRef<Play>(), staged = ref(false)
const stage = ref<InstanceType<typeof MirrorStage>>(), host = computed(() => stage.value?.host)
let reported = false
const mirror = useMirrorSession(host, {
  live: () => { playSound('success'); haptic('success', 18); report('ready') },
  failed: e => { report('fail'); if ((e as { code?: string })?.code === 'TRYON_QUOTA_EXCEEDED' && offer.paid.value && !isNative()) billing.purchase = 'tryon' },
})
const { phase, error, playing, changing, ratio, remaining, share, waiting } = mirror
const offer = useRealtimeOffer(tryOnAccess, ref<Tier>('STANDARD'))
function report(result: 'ready' | 'fail') { if (reported) return; reported = true; track('mirror_result', { result }) }

const plays = computed(() => list.value?.items ?? [])
const note = computed(() => {
  if (!tryOnAccess.value) return ''
  if (!tryOnAccess.value.enabled) return '镜头功能还没有对你开放。'
  if (offer.needsPoints.value) return '今天的免费时间用完了。'
  if (!offer.ready.value) return offer.remaining.value <= 0 ? '今天的时间用完了，明天再来玩。' : '魔镜暂时在休息，稍后再来。'
  if (offer.remaining.value > 0) return `今天还能玩 ${playTime(offer.remaining.value)}，点“开始”才计时`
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
  if (charge.value) { billing.purchase = 'tryon'; return }
  staged.value = true
  await nextTick()
  await mirror.open(tryOnAccess.value, matchMedia(CAMERA_LAYOUT_QUERY).matches || matchMedia('(orientation: portrait)').matches)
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
const shots = ref<Media[]>([]), gallery = ref(false), flash = ref(0), recording = ref(false), recorded = ref(0), saving = ref(false), said = ref('')
let recorder: Recorder | undefined, sayTimer = 0
function say(text: string) { said.value = text; clearTimeout(sayTimer); sayTimer = window.setTimeout(() => { said.value = '' }, 2400) }
async function takePhoto() {
  const video = mirror.video(), s = mirror.session.value
  if (phase.value !== 'live' || !video || !s) return
  flash.value++; playSound('tick'); haptic('medium', 12)
  try { shots.value.unshift(await tryOnApi.photo(s.id, await photo(video))); say('拍好了') } catch (e) { error.value = e instanceof Error ? e.message : '没有拍下来，再试一次。' }
}
async function record() {
  const video = mirror.video(), s = mirror.session.value, cap = tryOnAccess.value
  if (phase.value !== 'live' || !video || !s || !cap || recording.value || saving.value) return
  saving.value = true; let mic: MediaStream | undefined
  try {
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }) } catch { say('没有麦克风权限，这段没有声音') }
    if (phase.value !== 'live') { mic?.getTracks().forEach(t => t.stop()); return }
    const next = await startRecording(video, s.id, cap.limits, mic, seconds => { recorded.value = seconds }, () => { void stopRecord() }, e => { error.value = e.message; void stopRecord(true) }, 'AI 生成')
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

async function cancel() { await mirror.stop() }
async function closeStage() { await stopRecord(true); await mirror.close(); staged.value = false }
onMounted(() => { void load(); if (!tryOnAccess.value) void refreshTryOnAccess(); void mirror.recover() })
onBeforeUnmount(() => { clearTimeout(sayTimer); void stopRecord(true) })
</script>

<template>
  <div class="mirror-page">
    <template v-if="play && list">
      <MirrorHub v-if="!staged" :plays="plays" :categories="list.categories" :play="play" :note="note" :action="charge ? '充值点数' : '照照看'" :blocked="!canGo" @pick="choose" @back="goBack(router, '/try')" @shots="gallery = true" @go="go" />
      <MirrorStage v-else ref="stage" :plays="plays" :categories="list.categories" :play="play" :phase="phase" :remaining="remaining" :share="share" :waiting="waiting" :ratio="ratio" :changing="changing" :error="error" :recording="recording" :recorded="recorded" :saving="saving" :last="shots[0]" :can-start="canGo && !charge" :note="note"
        @pick="pick" @close="closeStage" @start="start" @cancel="cancel" @flip="mirror.flip" @photo="takePhoto" @record="record" @stop-record="stopRecord()" @shots="gallery = true" @dismiss="error = ''" />
      <button v-if="staged && phase === 'closed'" type="button" class="reopen" @click="go">重新打开镜头</button>
    </template>
    <div v-else class="blank">
      <button type="button" class="leave" @click="goBack(router, '/try')">返回</button>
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
  </div>
</template>

<style scoped>
.mirror-page { position: fixed; inset: 0; z-index: 900; overflow: hidden; background: #111; font-family: 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif; }
button { font: inherit; border: 0; }
.blank { position: absolute; inset: 0; display: grid; align-content: center; justify-items: center; gap: 12px; padding: 24px; text-align: center; color: #2a0a18; background: #ff9ec2; }
.leave { position: absolute; top: max(10px, env(safe-area-inset-top)); left: 16px; height: 44px; padding: 0 8px; color: inherit; background: none; }
.again { height: 48px; padding: 0 24px; font-weight: 700; color: #ff9ec2; background: #2a0a18; border-radius: 14px; }
.reopen { position: absolute; top: 50%; left: 50%; height: 52px; padding: 0 26px; font-size: 17px; font-weight: 700; color: #111; background: #fff; border-radius: 16px; transform: translate(-50%, -50%); }
.flash { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; animation: flash .35s ease-out; }
@keyframes flash { from { opacity: .9; } }
.said { position: absolute; top: max(72px, calc(env(safe-area-inset-top) + 64px)); left: 50%; padding: 8px 16px; font-size: 15px; color: #fff; background: #111111d9; border-radius: 12px; transform: translateX(-50%); pointer-events: none; }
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
