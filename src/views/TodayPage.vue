<script setup lang="ts">
// “今天”页（ToC 改版（二）第四节，方向 B · 今日封面）：一叠可以左右滑的搭配卡。
// 左滑换一套：不发任何推荐反馈（T2）。右滑就穿它：等同“今天穿了这套”，写穿着记录（T3）。全程零模型调用（T4）。
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { App } from 'ant-design-vue'
import { outfitMarkApi } from '../services/inspirations'
import { useRouter } from 'vue-router'
import { AppstoreAddOutlined, CameraOutlined, CheckCircleFilled, CloseOutlined, LoadingOutlined, RightOutlined, SkinOutlined, SwapOutlined, UndoOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import RecommendIntentBar from '../recommend/RecommendIntentBar.vue'
import SituationEcho from '../recommend/SituationEcho.vue'
import { latestRequest } from '../recommend/latest'
import CoverDeck from '../today/CoverDeck.vue'
import RecommendationDetailModal from '../recommend/RecommendationDetailModal.vue'
import PieceCards from '../today/PieceCards.vue'
import { recommendApi, rememberRun } from '../recommend/api'
import { fetchRecommendation, forgetRecommendation, getRecommendation, getRecommendationHit, markRecommendationChecked, persistRecommendation, recommendationKey, recommendationRevision, rememberDailyPreview, rememberRecommendation, takeWelcomeRecommendation } from '../recommend/session'
import { outfitScene } from '../recommend/sceneCache'
import type { IntentInput, Occasion, RecommendedOutfit, RecommendationView } from '../recommend/types'
import { closetApi } from '../services/api'
import type { Outfit } from '../domain/outfit'
import { useClosetStore } from '../stores/closet'
import { playSound } from '../services/sound'
import { track } from '../services/analytics'
import { celebrate, originOf } from '../services/celebrate'
import { appendUnique, coverTint, FIRST_BATCH, MORE_BATCH, REFILL_AT, scenePieces, TODAY_OCCASIONS } from '../today/deck'
import { readWorn, saveWorn, type WornToday } from '../today/worn'
import { rejectsDeck, settleRestored } from '../today/coldStart'
import NoticeBanner from '../announcements/NoticeBanner.vue'

const router = useRouter(); const closet = useClosetStore(); const { message } = App.useApp()
const intent = ref<IntentInput>({ occasion: 'DAILY' })
const conditionsOpen = ref(false)
const conditionDraft = ref<IntentInput>({})
const occasion = computed(() => intent.value.occasion || 'DAILY')
const requests = latestRequest()
type DeckState = { view: RecommendationView; queue: RecommendedOutfit[]; index: number; key: string; refilling: boolean }
const state = ref<DeckState | null>(null)
const view = computed(() => state.value?.view ?? null)
const queue = computed(() => state.value?.queue ?? [])
const index = computed({ get: () => state.value?.index ?? 0, set: value => { if (state.value) state.value.index = value } })
const loading = ref(true); const error = ref(''); const busy = ref(false); const trying = ref(false)
let switchTimer: ReturnType<typeof setTimeout> | undefined
const worn = ref<WornToday | null>(null); const showDeck = ref(true)
const undo = ref<{ index: number } | null>(null); let undoTimer = 0
const detailOpen = ref(false); const detailIndex = ref(0)
const saved = ref<Outfit[]>([])
const savedIds = new Map<string, string>()
const deck = ref<InstanceType<typeof CoverDeck> | null>(null)
const user = computed(() => closet.user?.username || 'local')
// 首次就地提示（P3，取代自动播放的新手指引）：第一次看到卡片时提示可以左右滑，划过一次或点 × 就不再出现。
const HINT_KEY = () => `yuda.today.hint.v1:${user.value}`
const hintOpen = ref((() => { try { return localStorage.getItem(HINT_KEY()) !== 'done' } catch { return false } })())
function dismissHint() { if (!hintOpen.value) return; hintOpen.value = false; try { localStorage.setItem(HINT_KEY(), 'done') } catch { /* storage blocked */ } }
const weather = computed(() => view.value?.intent.description || '')
const dateLine = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }).format(new Date())
const greeting = computed(() => { const h = new Date().getHours(); return h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好' })
const name = computed(() => closet.user?.displayName || closet.user?.username || '')
const remaining = computed(() => queue.value.length - index.value)
const finished = computed(() => !loading.value && !error.value && queue.value.length > 0 && remaining.value <= 0 && !view.value?.hasMore)
const empty = computed(() => !loading.value && !error.value && queue.value.length === 0)

const mode = 'today'
const selection = 'selected-conditions'
const input = computed(() => ({ ...intent.value, temperatureC: intent.value.temperatureC ?? undefined, requiredGarmentIds: [], count: FIRST_BATCH }))

async function load(fresh = false, delay = false) {
  clearTimeout(switchTimer)
  const ticket = requests.next()
  const owner = user.value
  const requested = input.value
  const key = recommendationKey(requested)
  const revision = recommendationRevision()
  rememberRecommendation(owner, 'today-selection', selection, { ...intent.value })
  if (!showDeck.value) return
  if (fresh) forgetRecommendation(owner, mode, key)
  const hit = getRecommendationHit<DeckState>(owner, mode, key)
  error.value = ''; undo.value = null; detailOpen.value = false
  if (hit) {
    const cached = hit.value
    cached.refilling = false
    state.value = cached; loading.value = false
    rememberRun(cached.view.runId)
    if (cached.index >= cached.queue.length) void refill()
    // 本机读来的（或放了一阵没核对的）卡组：后台核对服务端推荐输入指纹，不同才重算一次。
    if (hit.needsCheck) void verify(owner, key, hit.freshness, requested, revision, ticket)
    return
  }
  loading.value = true; state.value = null
  if (delay) {
    switchTimer = setTimeout(() => { if (requests.isLatest(ticket)) void load() }, 160)
    return
  }
  try {
    const result = await fetchRecommendation(owner, mode, key, () => recommendApi.recommend(requested, { remember: false }))
    if (!requests.isLatest(ticket) || owner !== user.value) return
    if (revision !== recommendationRevision()) { void load(); return }
    installDeck(result, owner, key, revision)
  } catch (cause) { if (requests.isLatest(ticket)) error.value = cause instanceof Error ? cause.message : '暂时没拿到今天的搭配。' }
  finally { if (requests.isLatest(ticket)) loading.value = false }
}

/**
 * 核对本机卡组（设计“今天页冷启动”）：指纹相同什么都不做；不同则丢掉这条、重算一次，旧卡组先留在屏幕上，
 * 新结果回来再整体替换并回到第一张。期间用户已经穿上这套、打开详情或换了条件，以用户操作为准：新结果只写缓存，下次进入用。
 * 核对失败（离线、5xx）保留旧卡组，不重试。
 */
async function verify(owner: string, key: string, saved: string | null, requested: IntentInput, revision: number, ticket: number) {
  const settled = await settleRestored(saved, () => recommendApi.freshness(), () => {
    forgetRecommendation(owner, mode, key)
    return fetchRecommendation(owner, mode, key, () => recommendApi.recommend(requested, { remember: false }))
  }).catch(() => null)
  if (!settled || owner !== user.value) return
  if (settled.verdict === 'same') { markRecommendationChecked(owner, mode, key); return }
  // 期间有写入（记穿着、存搭配等）：缓存已作废，这份新结果不用，下次进入再算。
  if (!settled.deck || revision !== recommendationRevision()) return
  const untouched = requests.isLatest(ticket) && showDeck.value && !detailOpen.value && state.value?.key === key
  installDeck(settled.deck, owner, key, revision, untouched)
}

function installDeck(result: RecommendationView, owner: string, key: string, revision: number, show = true) {
  const next: DeckState = { view: result, queue: appendUnique([], new Set(), result.outfits), index: 0, key, refilling: false }
  rememberRecommendation(owner, mode, key, next, revision, result.freshness ?? null)
  if (!show) return
  state.value = next
  rememberRun(result.runId)
  if (result.outfits[0] && result.intent.occasion === 'DAILY' && Object.keys(intent.value).every(field => field === 'occasion')) {
    rememberDailyPreview(owner, result.outfits[0])
  }
}

async function refill() {
  const current = state.value
  if (!showDeck.value || !current || current.refilling || !current.view.hasMore || current.queue.length - current.index > REFILL_AT) return
  const owner = user.value
  const runId = current.view.runId
  current.refilling = true
  try {
    const more = await fetchRecommendation(owner, 'more', runId, () => recommendApi.more(runId, MORE_BATCH))
    const added = appendUnique(current.queue, new Set(current.queue.map(outfit => outfit.key)), more.outfits)
    current.view = { ...current.view, hasMore: more.hasMore && added.length > current.queue.length }
    current.queue = added
  } catch {
    current.view = { ...current.view, hasMore: false }
    if (getRecommendation<DeckState>(owner, mode, current.key)?.view.runId === runId) forgetRecommendation(owner, mode, current.key)
  } finally { current.refilling = false }
}

/**
 * 记穿着、存搭配会让全站推荐缓存作废（services/api.ts），但衣柜没变，这一叠卡片仍然有效。写入后把它按新版本放回缓存，
 * “再看看别的”和从做张图回来都接着当前位置，不再重新要一轮、从第一套开始。
 */
function keepDeck() {
  const current = state.value
  if (current) rememberRecommendation(user.value, mode, current.key, current, recommendationRevision(), current.view.freshness ?? null)
}

function chooseOccasion(value: Occasion) {
  if (value === occasion.value) return
  intent.value = { ...intent.value, occasion: value, activity: undefined }
  playSound('tick')
  void load(false, true)
}
function openConditions() { conditionDraft.value = { ...intent.value }; conditionsOpen.value = true }
function applyConditions() { intent.value = { ...conditionDraft.value }; conditionsOpen.value = false; void load() }

function skip() {
  dismissHint()
  playSound('tick')
  clearTimeout(undoTimer); undo.value = { index: index.value }
  undoTimer = window.setTimeout(() => { undo.value = null }, 4000)
  index.value++
  void refill()
}
function takeBack() {
  if (!undo.value) return
  index.value = undo.value.index; undo.value = null; clearTimeout(undoTimer)
  void deck.value?.returnFromLeft()
}
async function wear(outfit: RecommendedOutfit, el: HTMLElement | null, via: 'swipe' | 'button' = 'button') {
  dismissHint()
  busy.value = true
  try {
    await recommendApi.wear({ garmentIds: outfit.garments.map(g => g.id), recommendationLogId: outfit.logId })
    worn.value = { date: new Date().toDateString(), name: outfit.name, garments: outfit.garments, logId: outfit.logId }
    saveWorn(user.value, worn.value); showDeck.value = false; undo.value = null
    // 穿过的这套翻过去：“再看看别的”从下一套接着看。
    if (queue.value[index.value]?.key === outfit.key) index.value++
    keepDeck()
    track('today_worn', { via })
    void celebrate('wear', originOf(el))
  } catch (cause) {
    playSound('error'); message.error(cause instanceof Error ? cause.message : '没有记下来，请再试一次。')
    // 服务端因衣物不可用等原因拒绝：本机卡组已经过时，丢掉，下次重新搭。
    if (rejectsDeck(cause) && state.value) forgetRecommendation(user.value, mode, state.value.key)
    void deck.value?.returnFromLeft()
  } finally { busy.value = false }
}
/** 保存为“我的搭配”；已经存过的同一套直接复用，返回搭配 id。 */
/** outfitScene 只用到名称和衣物 id，所以“今天穿了”的本机记录也能直接保存。 */
type Savable = { name: string; logId?: string | null; garments: { id: string }[] }
// 同一套正在保存时复用同一个请求（#309）：网络慢时连点「穿上看看」或 ☆ 不会存出好几套；服务端对同一推荐日志、同一组衣物也会复用已有搭配。
const saving = new Map<string, Promise<string | null>>()
function save(outfit: Savable, quiet = false): Promise<string | null> {
  const key = outfit.garments.map(g => g.id).sort().join(',')
  const existing = savedIds.get(key); if (existing) { if (!quiet) message.info('这套已经在我的搭配里了。'); return Promise.resolve(existing) }
  let pending = saving.get(key)
  if (!pending) { pending = saveOnce(outfit, key, quiet).finally(() => saving.delete(key)); saving.set(key, pending) }
  return pending
}
async function saveOnce(outfit: Savable, key: string, quiet: boolean): Promise<string | null> {
  try {
    const scene = await outfitScene(outfit as unknown as RecommendedOutfit)
    const created = await closetApi.saveOutfit(null, null, outfit.name, scene, outfit.logId)
    track('outfit_save', { from: 'recommend' })
    savedIds.set(key, created.id); saved.value = [created, ...saved.value]
    keepDeck()
    window.dispatchEvent(new CustomEvent('closet-outfit-saved'))
    if (!quiet) { playSound('pop'); message.success('已收进我的搭配') }
    return created.id
  } catch (cause) { message.error(cause instanceof Error ? cause.message : '没能保存这套搭配。'); return null }
}
/** 卡片上的 ☆：收进我的搭配并标“想穿”（穿搭灵感设计 5.1）。不发推荐反馈或弱信号，左右滑的约定不变。 */
async function like(outfit: Savable) {
  const id = await save(outfit, true)
  if (!id) return
  try {
    await outfitMarkApi.setFavorite(id, true)
    saved.value = saved.value.map(item => item.id === id ? { ...item, favorite: true } : item)
    track('outfit_favorited', { on: true, from: 'today' })
    playSound('pop'); message.success('收进想穿了')
  } catch { playSound('pop'); message.success('已收进我的搭配') }
}
/** 穿上看看：先存进我的搭配再去做张图（#309）。进行中不能再点；去之前翻到下一套，回来看到的是新的一套（等同左滑，不发推荐反馈）。 */
async function tryOn(outfit: Savable) {
  if (trying.value) return
  trying.value = true
  try {
    const id = await save(outfit, true)
    if (!id) return
    message.success('已存进我的搭配，去做上身图')
    if (showDeck.value && queue.value[index.value] === outfit) { index.value++; keepDeck(); void refill() }
    void router.push({ path: '/try', query: { outfit: id } })
  } finally { trying.value = false }
}
function open(outfit: RecommendedOutfit) { detailIndex.value = Math.max(0, queue.value.indexOf(outfit)); detailOpen.value = true }
function replace(i: number, next: RecommendedOutfit) { if (state.value) state.value.queue = queue.value.map((o, k) => k === i ? next : o) }
function again() { showDeck.value = true; void load() }
/** 运行放久了（410）：详情里换一件、解释提示“换一批”，点了等价于再来一批。 */
function reroll() { detailOpen.value = false; void load(true) }
// 卡组位置变化（划卡、撤销、续卡追加、换一件替换）后合并成一次本机保存，不每帧写。
watch(() => [state.value?.index, state.value?.queue, state.value?.view] as const, () => {
  const current = state.value
  if (current) persistRecommendation(user.value, mode, current.key)
})

async function loadSaved() {
  try { saved.value = (await closetApi.outfits()).slice(0, 8) } catch { saved.value = [] }
}
const wornTint = computed(() => worn.value ? coverTint(worn.value.garments) : '')

onMounted(() => {
  worn.value = readWorn(user.value); showDeck.value = !worn.value
  const owner = user.value
  intent.value = getRecommendation<IntentInput>(owner, 'today-selection', selection) ?? { occasion: 'DAILY' }
  const welcome = takeWelcomeRecommendation(owner)
  if (showDeck.value && welcome && Object.keys(intent.value).length === 1 && intent.value.occasion === 'DAILY') {
    installDeck(welcome, owner, recommendationKey(input.value), recommendationRevision())
    loading.value = false
  } else if (showDeck.value) void load()
  void loadSaved()
})
onUnmounted(() => { requests.next(); clearTimeout(switchTimer); clearTimeout(undoTimer) })
</script>

<template>
  <div class="today-page">
    <h1 class="page-title-sr">今天</h1>
    <section class="today-main">
      <header class="today-hello"><h2>{{ greeting }}<template v-if="name">，{{ name }}</template></h2><p>{{ dateLine }}<template v-if="weather"> · {{ weather }}</template></p></header>
      <NoticeBanner slot-key="TODAY_BANNER" />
      <div class="today-occasions" role="radiogroup" aria-label="今天的场合">
        <a-button v-for="o in TODAY_OCCASIONS" :key="o.value" shape="round" class="today-chip" :class="{ on: occasion === o.value }" role="radio" :aria-checked="occasion === o.value" @click="chooseOccasion(o.value)">{{ o.label }}</a-button>
        <a-button @click="openConditions">更多条件</a-button>
      </div>
      <SituationEcho :situation="view?.intent.situation" private-visible />
      <a-modal v-model:open="conditionsOpen" title="穿搭条件" :footer="null"><RecommendIntentBar v-model="conditionDraft" :loading="loading" submit-label="查看搭配" @submit="applyConditions" /></a-modal>

      <div v-if="worn && !showDeck" class="today-done" :style="{ '--tint': wornTint }">
        <span class="today-done-tag"><CheckCircleFilled /> 已记下今天穿这套</span>
        <div class="today-done-collage"><PieceCards :pieces="worn.garments" /></div>
        <h3>今天就穿「{{ worn.name }}」</h3>
        <p>之后的推荐会参考你今天穿了什么。</p>
        <div class="today-done-actions"><a-button size="large" @click="again">再看看别的</a-button><a-button type="primary" size="large" :loading="trying" @click="tryOn(worn)"><SkinOutlined v-if="!trying" /> 穿上看看</a-button></div>
        <RouterLink class="today-done-calendar" to="/calendar">看看这个月</RouterLink>
      </div>
      <template v-else>
        <div v-if="loading" class="today-skeleton" aria-busy="true"><a-skeleton active :paragraph="{ rows: 6 }" /></div>
        <div v-else-if="error" class="today-state">
          <h3>今天的搭配暂时没拿到</h3><p>{{ error }}</p><a-button type="primary" size="large" @click="load(true)"><ReloadOutlined /> 再试一次</a-button>
        </div>
        <div v-else-if="empty" class="today-state">
          <h3>{{ view?.emptyReason || '衣柜里的衣服还不够搭一套' }}</h3>
          <p>放几件衣服进来，鱼搭就能每天给你搭一套。</p>
          <div class="today-state-actions"><a-button type="primary" size="large" @click="router.push('/wardrobe?presets=1')"><AppstoreAddOutlined /> 从常见单品挑</a-button><a-button size="large" @click="router.push('/add')"><CameraOutlined /> 拍一件</a-button></div>
        </div>
        <div v-else-if="finished" class="today-state">
          <h3>这一批看完啦</h3><p>换个场合，或者再来一批。</p><a-button type="primary" size="large" @click="load(true)"><ReloadOutlined /> 再来一批</a-button>
        </div>
        <template v-else>
          <div v-if="hintOpen" class="today-hint" role="note"><SwapOutlined /><b class="today-hint-text">左滑换一套，右滑就穿它</b><a-button type="text" size="small" aria-label="知道了" @click="dismissHint"><CloseOutlined /></a-button></div>
          <CoverDeck ref="deck" :outfits="queue" :index="index" :busy="busy || trying" @skip="skip" @wear="wear" @save="o => like(o)" @open="open" />
        </template>
      </template>
      <Transition name="today-undo"><a-button v-if="undo" shape="round" class="today-undo" @click="takeBack"><UndoOutlined /> 撤回</a-button></Transition>
    </section>

    <aside class="today-side">
      <button v-if="showDeck && queue[index]" type="button" class="today-strip" :disabled="trying" :aria-busy="trying" @click="tryOn(queue[index]!)">
        <span class="today-strip-icon"><LoadingOutlined v-if="trying" /><SkinOutlined v-else /></span><span><b>穿上看看</b><small>{{ trying ? '正在存进我的搭配…' : '存进我的搭配，再做上身图' }}</small></span><RightOutlined />
      </button>
      <div class="today-sec"><h2>我的搭配</h2><RouterLink to="/outfits">全部 <RightOutlined /></RouterLink></div>
      <div v-if="saved.length" class="today-saved">
        <RouterLink v-for="o in saved" :key="o.id" :to="`/outfits/${o.id}`" class="today-saved-item"><span class="today-saved-media"><PieceCards :pieces="scenePieces(o.scene)" :title="o.name" :size="320" compact /></span><b>{{ o.name }}</b></RouterLink>
      </div>
      <p v-else class="today-quiet">遇到喜欢的，点 ☆ 收进想穿。</p>
      <template v-if="closet.pendingCount">
        <div class="today-sec"><h2>衣柜动态</h2></div>
        <RouterLink to="/pending" class="today-strip"><span class="today-strip-icon mint">{{ closet.pendingCount > 99 ? '99+' : closet.pendingCount }}</span><span><b>{{ closet.pendingCount }} 件新衣服在整理</b><small>做好会自动收进衣柜，个别需要你确认一下</small></span><RightOutlined /></RouterLink>
      </template>
    </aside>

    <RecommendationDetailModal v-if="view" v-model:open="detailOpen" v-model:index="detailIndex" :run-id="view.runId" :outfits="queue" reloadable @replace="replace" @reload="reroll" />
  </div>
</template>

<style scoped>
.today-page { display: grid; gap: 8px; max-width: 1180px; margin: 0 auto; padding: 4px 16px 0; }
.page-title-sr { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.today-main { position: relative; min-width: 0; }
.today-hint { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; padding: 4px 4px 4px 14px; text-align: left; border-radius: 12px; color: var(--accent-strong); background: var(--accent-soft); font-size: 13px; animation: today-rise .4s var(--ease-out); }
.today-hint-text { flex: 1; min-width: 0; overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.today-hint .ant-btn { color: inherit; }
.today-main :deep(.today-hint + .cover-deck .cover-stack) { height: clamp(320px, calc(100dvh - 422px), 520px); }
.today-hello { margin: 4px 0 14px; }
.today-hello h2 { margin: 0; font-size: 22px; font-weight: 650; letter-spacing: -.01em; }
.today-hello p { margin: 2px 0 0; overflow: hidden; font-size: 13px; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; }
.today-occasions { display: flex; gap: 8px; margin: 0 -16px 14px; padding: 2px 16px; overflow-x: auto; scrollbar-width: none; }
.today-occasions::-webkit-scrollbar { display: none; }
.today-chip.ant-btn { flex: none; height: 34px; padding: 0 16px; border: 0; border-radius: 999px; color: var(--muted-strong); background: var(--surface-alt); box-shadow: none; }
html .today-chip.ant-btn:not(.on):hover { color: var(--ink); background: var(--selection-bg); }
.today-chip.on.ant-btn, html .today-chip.on.ant-btn:hover { color: var(--action-fg); background: var(--action-bg); font-weight: 600; }
.today-skeleton, .today-state { min-height: 420px; padding: 28px 24px; border-radius: 20px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.today-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; }
.today-state h3 { margin: 0; font-size: 18px; font-weight: 600; }
.today-state p { margin: 0 0 12px; color: var(--muted); }
.today-done-calendar { display: block; margin-top: 10px; text-align: center; font-size: 13px; color: var(--muted-strong); text-decoration: underline; text-underline-offset: 3px; }
.today-state-actions, .today-done-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
.today-done { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; min-height: 420px; padding: 22px; border-radius: 20px; text-align: center; background: var(--surface); box-shadow: 0 0 0 1px var(--line); animation: today-rise .5s var(--ease-out); }
@keyframes today-rise { from { opacity: 0; transform: translateY(14px) scale(.98); } }
.today-done-tag { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--success); }
.today-done-collage { position: relative; width: min(72%, 320px); aspect-ratio: 1; border-radius: 14px; background: color-mix(in srgb, var(--tint) 12%, var(--surface-alt)); }
.today-done-collage img { position: absolute; object-fit: contain; filter: drop-shadow(0 10px 14px #0000001f); }
.today-done h3 { margin: 8px 0 0; font-size: 20px; font-weight: 600; }
.today-done p { margin: 0 0 12px; color: var(--muted); font-size: 14px; }
.today-undo.ant-btn { position: fixed; left: 50%; bottom: calc(var(--dock-space) + 12px); z-index: 40; height: 40px; padding: 0 18px; border: 0; border-radius: 999px; color: var(--action-fg); background: var(--action-bg); box-shadow: 0 10px 24px -8px #0000004d; transform: translateX(-50%); }
.today-undo-enter-active, .today-undo-leave-active { transition: opacity .2s ease, transform .3s var(--spring); }
.today-undo-enter-from, .today-undo-leave-to { opacity: 0; transform: translate(-50%, 12px); }
.today-side { min-width: 0; padding-top: 18px; }
.today-sec { display: flex; align-items: baseline; margin: 24px 0 10px; }
.today-sec h2 { margin: 0; font-size: 17px; font-weight: 650; }
.today-sec a { margin-left: auto; display: inline-flex; align-items: center; gap: 2px; font-size: 13px; color: var(--muted); }
.today-strip { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border: 0; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); color: var(--ink); text-align: left; cursor: pointer; font: inherit; }
.today-strip:disabled { cursor: progress; opacity: .72; }
.today-strip > span:nth-child(2) { flex: 1; min-width: 0; }
.today-strip b { display: block; font-size: 15px; font-weight: 600; }
.today-strip small { display: block; color: var(--muted); font-size: 12px; }
.today-strip > .anticon { color: var(--muted-subtle); font-size: 12px; }
.today-strip-icon { display: grid; flex: none; place-items: center; width: 40px; height: 40px; border-radius: 12px; color: var(--ink); background: var(--surface-alt); font-size: 18px; font-weight: 600; }
.today-strip-icon.mint { color: var(--accent-strong); background: var(--accent-soft); font-size: 13px; }
.today-saved { display: flex; gap: 12px; margin: 0 -16px; padding: 0 16px 4px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.today-saved::-webkit-scrollbar { display: none; }
.today-saved-item { flex: none; width: 132px; scroll-snap-align: start; }
.today-saved-media { display: block; aspect-ratio: 1; overflow: hidden; border-radius: 14px; background: var(--surface-alt); }
.today-saved-item b { display: block; margin: 6px 4px 0; overflow: hidden; font-size: 13px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.today-quiet { margin: 0; color: var(--muted); font-size: 13px; }
@media (min-width: 1024px) {
  .today-page { grid-template-columns: minmax(0, 560px) minmax(0, 1fr); gap: 48px; align-items: start; padding-top: 12px; }
  .today-hello h2 { font-size: 30px; }
  .today-side { padding-top: 112px; }
  .today-saved { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); margin: 0; padding: 0; overflow: visible; }
  .today-saved-item { width: auto; }
}
@media (prefers-reduced-motion: reduce) { .today-done { animation: none; } .today-undo-enter-active, .today-undo-leave-active { transition: none; } }
</style>
