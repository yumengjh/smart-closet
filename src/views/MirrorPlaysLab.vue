<script setup lang="ts">
/** 本地测试页：逐条试镜头玩法的提示词并打分（/lab/plays，只在开发模式存在）。成绩和截图只存在本机浏览器。 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Button as AButton, Switch as ASwitch, Textarea as ATextarea, message } from 'ant-design-vue'
import { TryOnCamera } from '../tryon/camera'
import { emergencyStop, finished, tryOnApi, type Capabilities, type Prepared, type Session } from '../tryon/api'
import { createUuid } from '../domain/id'
import { GROUPS, ISSUES, PLAYS, SELF_PHOTO_PROMPT, keepsFace, usesSelfPhoto, report, scoreKey, type Play, type Scores, type Verdict } from '../lab/mirrorPlays'

const STORE = 'mirror-plays-lab'
/** 单条试到这个时长自动结束，免得忘了关一直扣积分。 */
const PER_PLAY = 30
const host = ref<HTMLElement>(), cap = ref<Capabilities>(), session = ref<Session>()
const opened = ref(false), busy = ref(''), live = ref(false), error = ref('')
const current = ref<Play>(PLAYS[0]), prompt = ref(PLAYS[0].prompt), keepFace = ref(keepsFace(PLAYS[0])), selfPhoto = ref(usesSelfPhoto(PLAYS[0])), elapsed = ref(0), total = ref(0)
const scores = ref<Scores>(load())
let camera: TryOnCamera | undefined, base: Prepared | undefined, timer = 0, pulseTimer = 0, last = 0, gone = false

function load(): Scores { try { return JSON.parse(localStorage.getItem(STORE) || '{}') } catch { return {} } }
function save() { try { localStorage.setItem(STORE, JSON.stringify(scores.value)) } catch { message.warning('本机存储满了，这次的截图没保存。') } }
const model = computed(() => session.value && !finished(session.value) && session.value.model || cap.value?.limits.standardModel || 'x2.1')
const rate = computed(() => model.value.endsWith('-flash') ? 0.5 : 1)
const score = computed(() => scores.value[scoreKey(model.value, current.value.id)])
const done = computed(() => PLAYS.filter(p => scores.value[scoreKey(model.value, p.id)]?.verdict).length)
const text = (e: unknown) => e instanceof Error ? e.message : String(e)

async function refresh() { cap.value = await tryOnApi.capabilities() }
/** 会话必须先有一份“准备”；玩法不用参考图，这里放一张不会发给模型的灰色占位图。 */
async function placeholder(): Promise<Prepared> {
  if (base && base.expiresAtMs > Date.now() + 60_000) return base
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#c8c8c8'; ctx.fillRect(0, 0, 256, 256)
  const blob = await new Promise<Blob>((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('占位图生成失败')), 'image/png'))
  const uploaded = await tryOnApi.upload(new File([blob], 'play.png', { type: 'image/png' }))
  return base = await tryOnApi.prepare([{ type: 'TEMPORARY', id: uploaded.id }])
}
/** 开始前截下的整张本人原画，只在打开“参考我的照片”时上传。只裁出脸试过：模型会把它当成要贴的东西，额头长出眼睛。 */
let face: Blob | undefined, facePath = ''
const facePreview = ref('')
async function captureFace() {
  const v = camera?.localVideo
  if (!v?.videoWidth) return
  const canvas = document.createElement('canvas'), k = Math.min(1, 1024 / Math.max(v.videoWidth, v.videoHeight))
  canvas.width = Math.round(v.videoWidth * k); canvas.height = Math.round(v.videoHeight * k)
  canvas.getContext('2d')!.drawImage(v, 0, 0, canvas.width, canvas.height)
  face = await new Promise<Blob | undefined>(ok => canvas.toBlob(b => ok(b ?? undefined), 'image/jpeg', 0.92))
  facePreview.value = canvas.toDataURL('image/jpeg', 0.7)
}
async function conditions(p: Prepared, sessionId: string): Promise<Prepared> {
  const words = prompt.value.trim()
  if (!selfPhoto.value) return { ...p, prompt: words, faceRestoration: keepFace.value }
  if (!facePath) {
    if (!face) throw new Error('这次没有截到你的照片，请结束后重新开始。')
    const uploaded = await tryOnApi.upload(new File([face], 'face.jpg', { type: 'image/jpeg' }))
    const own = await tryOnApi.prepare([{ type: 'TEMPORARY', id: uploaded.id }])
    facePath = (await tryOnApi.upstreamReference(sessionId, own)).referencePath
  }
  return { ...p, prompt: words + SELF_PHOTO_PROMPT, referencePath: facePath, faceRestoration: keepFace.value }
}
async function open() {
  error.value = ''; busy.value = '正在打开镜头…'
  try {
    await refresh()
    camera ??= new TryOnCamera(host.value!, () => { live.value = true; busy.value = ''; elapsed.value = 0; last = performance.now(); void pulse() }, e => { error.value = e.message; void stop() })
    await camera.open(undefined, cap.value?.limits.standardModel)
    opened.value = camera.ready
  } catch (e) { error.value = text(e) } finally { busy.value = '' }
}
const active = () => Boolean(session.value && !finished(session.value))
async function choose(play: Play) {
  if (busy.value) return
  current.value = play; prompt.value = play.prompt; keepFace.value = keepsFace(play); selfPhoto.value = usesSelfPhoto(play)
  if (active()) await apply()
}
async function apply() {
  const s = session.value
  if (!camera || !base || !s || !prompt.value.trim()) return
  try { await camera.change(await conditions(base, s.id)); elapsed.value = 0; last = performance.now() }
  catch (e) { error.value = text(e); await stop() }
}
async function start() {
  if (!camera || busy.value || active() || !prompt.value.trim()) return
  error.value = ''; busy.value = '正在连接…'; face = undefined; facePath = ''
  try {
    await captureFace()
    const p = await placeholder(), s = await tryOnApi.start(p, createUuid(), 'STANDARD')
    if (gone || document.hidden) { emergencyStop(s.id); busy.value = ''; return }
    session.value = s
    if (s.state !== 'RESERVED') throw new Error('账户名额被占用，请先结束别的试穿页面，再重试。')
    await camera.start(s.id, s.environment, await conditions(p, s.id), { vendor: 'XMAX', model: s.model })
    if (!live.value) busy.value = '已连接，等第一帧…'
  } catch (e) { error.value = text(e); await stop() }
}
let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  const s = session.value
  live.value = false; busy.value = ''; base = undefined
  try {
    if (s && !finished(s)) emergencyStop(s.id)
    await Promise.allSettled([camera?.stop(), s && !finished(s) ? tryOnApi.stop(s.id) : undefined])
    session.value = undefined
    if (!gone) await refresh().catch(() => {})
  } finally { stopping = false }
}
async function pulse() {
  const s = session.value
  if (!s || finished(s) || stopping) return
  try {
    const next = await tryOnApi.pulse(s.id, live.value, camera?.diagnostic)
    if (session.value?.id !== s.id) return
    session.value = next
    if (finished(next) || ['STOPPING', 'UNKNOWN'].includes(next.state)) { error.value = '这次连接已结束（时长用完或超时），可以重新开始。'; live.value = false; busy.value = ''; await camera?.stop(); session.value = undefined; await refresh() }
  } catch (e) { if (session.value?.id === s.id && Date.now() - s.createdAtMs > 15_000) { error.value = text(e); await stop() } }
}
function tick() {
  if (!live.value) return
  const now = performance.now(), delta = (now - last) / 1000
  last = now; elapsed.value += delta; total.value += delta
  const key = scoreKey(model.value, current.value.id), old = scores.value[key]
  scores.value[key] = { ...old, issues: old?.issues ?? [], seconds: (old?.seconds ?? 0) + delta }
  if (elapsed.value >= PER_PLAY) { save(); message.info(`这一条试满 ${PER_PLAY} 秒，已自动结束。`); void stop() }
}
function shot(): string | undefined {
  const v = camera?.video
  if (!live.value || !v?.videoWidth) return
  const canvas = document.createElement('canvas'), k = Math.min(1, 360 / Math.max(v.videoWidth, v.videoHeight))
  canvas.width = v.videoWidth * k; canvas.height = v.videoHeight * k
  canvas.getContext('2d')!.drawImage(v, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.7)
}
function rateIt(verdict: Verdict) {
  const key = scoreKey(model.value, current.value.id), old = scores.value[key]
  scores.value[key] = { seconds: old?.seconds ?? 0, issues: old?.issues ?? [], verdict, prompt: prompt.value.trim(), keepFace: keepFace.value, selfPhoto: selfPhoto.value, shot: shot() ?? old?.shot }
  save()
}
function toggleIssue(issue: string) {
  const key = scoreKey(model.value, current.value.id), old = scores.value[key] ?? { issues: [], seconds: 0 }
  scores.value[key] = { ...old, issues: old.issues.includes(issue) ? old.issues.filter(i => i !== issue) : [...old.issues, issue] }
  save()
}
async function copy() {
  const out = report(scores.value)
  if (!out) { message.info('还没有打分。'); return }
  try { await navigator.clipboard.writeText(out); message.success('结果已复制，发给我就行。') } catch { message.error('复制失败，请允许剪贴板权限。') }
}
function leave() { if (active()) { error.value = '页面切到后台，已结束，免得继续扣积分。'; void stop() } }
const hidden = () => { if (document.hidden) leave() }
onMounted(() => {
  void refresh().catch(e => { error.value = text(e) })
  timer = window.setInterval(tick, 250); pulseTimer = window.setInterval(() => { void pulse() }, 5000)
  document.addEventListener('visibilitychange', hidden); window.addEventListener('pagehide', leave)
})
onBeforeUnmount(() => {
  gone = true; clearInterval(timer); clearInterval(pulseTimer)
  document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', leave)
  save(); void stop().finally(() => camera?.dispose())
})
</script>

<template>
  <div class="plays">
    <section class="left">
      <div class="stage"><div ref="host" class="host" /><p v-if="!opened" class="empty">先打开镜头，这一步不扣积分</p><p v-if="busy" class="tip">{{ busy }}</p><p v-else-if="live" class="tip">{{ current.name }} · {{ Math.floor(elapsed) }} 秒</p></div>
      <p v-if="error" class="error">{{ error }}</p>
      <div class="row">
        <AButton v-if="!opened" type="primary" :disabled="Boolean(busy)" @click="open">打开镜头</AButton>
        <AButton v-else-if="!session" type="primary" :disabled="Boolean(busy)" @click="start">开始试“{{ current.name }}”</AButton>
        <AButton v-else danger @click="stop">结束</AButton>
        <span class="muted">模型 {{ model }} · 本页约用 {{ Math.round(total * rate) }} 积分 · 今日还剩 {{ cap?.quota.remaining ?? '…' }} 秒 · 已打分 {{ done }}/{{ PLAYS.length }}</span>
      </div>
      <p class="muted">{{ current.hint }}</p>
      <ATextarea v-model:value="prompt" :auto-size="{ minRows: 2, maxRows: 5 }" :maxlength="500" />
      <div class="row"><AButton size="small" :disabled="!live" @click="apply">用改过的提示词</AButton><AButton size="small" @click="prompt = current.prompt">恢复原文</AButton><label class="row"><ASwitch v-model:checked="keepFace" size="small" :disabled="Boolean(busy)" @change="live && apply()" />贴回原脸</label><label class="row"><ASwitch v-model:checked="selfPhoto" size="small" :disabled="Boolean(busy)" @change="live && apply()" />参考我的照片</label><img v-if="facePreview" class="face" :src="facePreview" alt="发给模型的本人照片"></div>
      <div class="row">
        <b>效果</b>
        <AButton v-for="v in (['好', '一般', '不行'] as const)" :key="v" :type="score?.verdict === v ? 'primary' : 'default'" @click="rateIt(v)">{{ v }}</AButton>
      </div>
      <div class="row">
        <b>问题</b>
        <AButton v-for="i in ISSUES" :key="i" size="small" :type="score?.issues.includes(i) ? 'primary' : 'default'" @click="toggleIssue(i)">{{ i }}</AButton>
      </div>
    </section>
    <section class="right">
      <div class="row"><b>玩法</b><AButton size="small" @click="copy">复制结果</AButton></div>
      <template v-for="g in GROUPS" :key="g">
        <h3>{{ g }}</h3>
        <div class="list">
          <AButton v-for="p in PLAYS.filter(x => x.group === g)" :key="p.id" class="play" :type="current.id === p.id ? 'primary' : 'default'" :disabled="Boolean(busy)" @click="choose(p)">
            <img v-if="scores[scoreKey(model, p.id)]?.shot" :src="scores[scoreKey(model, p.id)]!.shot" alt="">
            <span>{{ p.name }}</span><small>{{ scores[scoreKey(model, p.id)]?.verdict || '未试' }}</small>
          </AButton>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.plays { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(280px, 1fr); gap: 24px; max-width: 1400px; margin: 0 auto; padding: 20px 20px 120px; }
.stage { position: relative; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 14px; background: #17181a; }
.host { position: absolute; inset: 0; }
.host :deep(.tryon-local), .host :deep(.tryon-remote) { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; }
.host :deep(video) { object-fit: contain !important; }
.host :deep(.tryon-remote) { visibility: hidden; }
.host.has-result :deep(.tryon-remote) { visibility: visible; }
.host.has-result :deep(.tryon-local) { inset: auto 12px 12px auto !important; width: 24% !important; height: 24% !important; z-index: 3; border-radius: 8px; overflow: hidden; }
.empty, .tip { position: absolute; margin: 0; color: #fff; }
.empty { inset: 0; display: grid; place-items: center; }
.tip { left: 12px; top: 12px; z-index: 4; padding: 4px 10px; border-radius: 8px; background: #000a; font-variant-numeric: tabular-nums; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 12px 0; }
.face { height: 56px; border-radius: 8px; }
.muted { color: #777; font-size: 13px; }
.error { margin: 12px 0 0; color: #c0392b; }
h3 { margin: 14px 0 8px; font-size: 14px; }
.list { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 8px; }
.play { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; height: auto; padding: 8px 10px; white-space: normal; text-align: left; }
.play img { width: 100%; aspect-ratio: 16 / 9; object-fit: contain; border-radius: 6px; }
.play small { opacity: .7; }
@media (max-width: 900px) { .plays { grid-template-columns: minmax(0, 1fr); } }
</style>
