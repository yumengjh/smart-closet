<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { mayPoll } from '../domain/accountSession'
import { useClosetStore } from '../stores/closet'
import RecommendIntentBar from './RecommendIntentBar.vue'
import RecommendationGroup, { type RecommendationProgress } from './RecommendationGroup.vue'
import InspirationBlock from './InspirationBlock.vue'
import { recommendApi, rememberRun } from './api'
import { latestRequest } from './latest'
import { fetchRecommendation, forgetRecommendation, getRecommendation, recommendationKey, recommendationRevision, rememberDailyPreview, rememberRecommendation } from './session'
import type { IntentInput, RecommendationView } from './types'

/** "今天穿什么" panel, shown as its own tab of the outfit page (design 8.1). Zero model calls. */
const MODE = 'yixu.recommend.strip-mode.v1'
const CACHE_MODE = 'outfit-recommend'
const CONDITION_DELAY = 150
const props = defineProps<{ active: boolean; requiredGarmentId?: string }>()
const emit = defineEmits<{ clearRequired: [] }>()
const closet = useClosetStore()
const owner = computed(() => closet.user?.username)
const initialIntent: IntentInput = { occasion: 'DAILY', temperatureC: null, avoidColors: [] }
const initialRequest: IntentInput = { occasion: 'DAILY', avoidColors: [], requiredGarmentIds: [], count: 3 }
const dailyKey = recommendationKey(initialRequest)
const intent = ref<IntentInput>(props.requiredGarmentId ? { ...initialIntent, occasion: undefined } : initialIntent)
const applied = ref(intent.value)
const request = computed<IntentInput>(() => ({
  ...applied.value,
  temperatureC: applied.value.temperatureC ?? undefined,
  requiredGarmentIds: props.requiredGarmentId ? [props.requiredGarmentId] : [],
  groupBy: props.requiredGarmentId && !applied.value.occasion ? 'OCCASION' : undefined,
  count: 3,
}))
const conditionKey = computed(() => recommendationKey(request.value))
const mode = ref<'recommend' | 'inspiration'>(props.requiredGarmentId ? 'recommend' : readMode())
const recommendVisible = computed(() => props.active && mode.value === 'recommend')
const inspirationVisible = computed(() => props.active && mode.value === 'inspiration')
const visited = ref(false)
type Result = { view: RecommendationView; progress: RecommendationProgress }
const displayed = ref<(Result & { owner: string; key: string }) | null>(null)
const loading = ref(false)
const error = ref('')
const runs = latestRequest()
let timer: ReturnType<typeof setTimeout> | undefined
let profileOwner: string | undefined

function readMode() { try { return localStorage.getItem(MODE) === 'inspiration' ? 'inspiration' : 'recommend' } catch { return 'recommend' } }
watch(mode, v => { try { localStorage.setItem(MODE, v) } catch { /* storage blocked */ } })

function display(username: string, key: string, result: Result) {
  displayed.value = { ...result, owner: username, key }
  error.value = ''
}

function load(debounce = false, fresh = false) {
  const username = owner.value
  if (!recommendVisible.value || !username || !mayPoll()) return
  clearTimeout(timer)
  const ticket = runs.next()
  const key = conditionKey.value
  const input = request.value
  const cached = getRecommendation<Result>(username, CACHE_MODE, key)
  if (cached && !fresh && !cached.progress.expired) {
    display(username, key, cached)
    loading.value = false
    rememberRun(cached.view.runId)
    return
  }
  if (cached) forgetRecommendation(username, CACHE_MODE, key)
  loading.value = true
  error.value = ''
  const current = () => runs.isLatest(ticket) && recommendVisible.value && owner.value === username && conditionKey.value === key && mayPoll()
  async function fetchConditions(username: string) {
    if (!current()) return
    const revision = recommendationRevision()
    try {
      const view = await fetchRecommendation(username, CACHE_MODE, key, () => recommendApi.recommend(input, { remember: false }))
      if (!current()) return
      const next = { view, progress: { pages: new Map() } }
      display(username, key, next)
      if (revision === recommendationRevision()) {
        rememberRecommendation(username, CACHE_MODE, key, next, revision)
        rememberRun(view.runId)
        if (key === dailyKey && view.outfits[0]) rememberDailyPreview(username, view.outfits[0])
      }
    } catch (e) { if (current()) error.value = e instanceof Error ? e.message : '推荐暂时不可用。' }
    finally { if (current()) loading.value = false }
  }
  if (debounce) timer = setTimeout(() => { void fetchConditions(username) }, CONDITION_DELAY)
  else void fetchConditions(username)
}

function submit() {
  const key = conditionKey.value
  applied.value = intent.value
  if (conditionKey.value === key && !loading.value) load()
}

function expired(runId: string, foreground: boolean) {
  const result = displayed.value
  if (!result || result.view.runId !== runId) return
  const cached = getRecommendation<Result>(result.owner, CACHE_MODE, result.key)
  if (cached?.view.runId === runId) forgetRecommendation(result.owner, CACHE_MODE, result.key)
  if (foreground && result.key === conditionKey.value && !loading.value) load()
}

watch(() => props.requiredGarmentId, required => {
  if (required) mode.value = 'recommend'
  intent.value = required
    ? { ...intent.value, occasion: undefined, activity: undefined }
    : { ...intent.value, occasion: intent.value.occasion ?? 'DAILY' }
  applied.value = intent.value
})

watch([() => props.active, owner], ([active, username]) => {
  if (!active || !username || username === profileOwner) return
  profileOwner = username
  recommendApi.profile().catch(() => {})
}, { immediate: true })

watch([recommendVisible, owner, conditionKey], ([visible, username], [wasVisible, previousOwner]) => {
  clearTimeout(timer)
  runs.next()
  loading.value = false
  if (displayed.value?.owner !== username) displayed.value = null
  if (!visible) return
  visited.value = true
  load(wasVisible && username === previousOwner)
}, { immediate: true })

onBeforeUnmount(() => { clearTimeout(timer); runs.next() })
</script>
<template>
  <section class="recommend-strip" aria-label="今天穿什么">
    <a-segmented v-model:value="mode" class="recommend-strip-mode" :options="[{ value: 'recommend', label: '为我搭配' }, { value: 'inspiration', label: '今日灵感' }]" aria-label="推荐方式" />
    <div v-show="mode === 'inspiration'" class="recommend-strip-body"><InspirationBlock :active="inspirationVisible" /></div>
    <div v-if="visited" v-show="mode === 'recommend'" class="recommend-strip-body">
      <div class="recommend-conditions">
        <RecommendIntentBar v-model="intent" :loading="loading" :allow-any="Boolean(requiredGarmentId)" submit-label="重新推荐" auto-run @submit="submit" />
        <div v-if="requiredGarmentId" class="recommend-required"><span>围绕你选的那件衣物搭配</span><a-button type="link" size="small" @click="emit('clearRequired')">不指定</a-button></div>
      </div>
      <a-alert v-if="error" type="warning" show-icon :message="error"><template #action><a-button size="small" @click="load()">重试</a-button></template></a-alert>
      <div v-if="loading && !displayed" class="recommend-cards" aria-busy="true"><article v-for="i in 3" :key="i" class="recommend-card recommend-card-placeholder"><span class="recommend-preview-loading" /><span class="recommend-placeholder-line" /><span class="recommend-placeholder-line short" /></article></div>
      <RecommendationGroup v-else-if="recommendVisible && displayed" :key="displayed.view.runId" :view="displayed.view" :progress="displayed.progress" :active="!loading && displayed.key === conditionKey" renewable :class="{ 'is-refreshing': loading }" @expired="expired" @renew="load(false, true)" />
    </div>
  </section>
</template>
