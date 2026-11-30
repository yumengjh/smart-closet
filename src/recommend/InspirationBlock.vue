<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { BulbOutlined } from '@ant-design/icons-vue'
import { mayPoll } from '../domain/accountSession'
import { useClosetStore } from '../stores/closet'
import RecommendationGroup, { type RecommendationProgress } from './RecommendationGroup.vue'
import { recommendApi, rememberRun } from './api'
import { dateLocale } from './dateLocale'
import { latestRequest } from './latest'
import { fetchRecommendation, forgetRecommendation, getRecommendation, recommendationKey, recommendationRevision, rememberRecommendation } from './session'
import type { InspirationView } from './types'

/** 今日灵感 (P4): reviewed 搭法 filled with the user's own clothes, plus "差一件就能穿" hints. Zero model calls. */
const props = withDefaults(defineProps<{ active?: boolean; temperatureC?: number | null }>(), { active: true })
const CACHE_MODE = 'outfit-inspiration'
const closet = useClosetStore()
const owner = computed(() => closet.user?.username)
const date = ref<string>()
const place = ref('')
const applied = ref<{ date?: string; place?: string }>({})
const request = computed(() => ({ temperatureC: props.temperatureC ?? undefined, ...applied.value }))
const conditionKey = computed(() => recommendationKey(request.value))
type Result = { data: InspirationView; progress: RecommendationProgress }
const displayed = ref<(Result & { owner: string; key: string }) | null>(null)
const data = computed(() => displayed.value?.data)
const loading = ref(false)
const error = ref('')
const runs = latestRequest()

async function load(fresh = false) {
  const username = owner.value
  if (!props.active || !username || !mayPoll()) return
  const ticket = runs.next()
  const key = conditionKey.value
  const { temperatureC, date, place } = request.value
  const cached = getRecommendation<Result>(username, CACHE_MODE, key)
  error.value = ''
  if (cached && !fresh && !cached.progress.expired) {
    displayed.value = { ...cached, owner: username, key }
    loading.value = false
    rememberRun(cached.data.view.runId)
    return
  }
  if (cached) forgetRecommendation(username, CACHE_MODE, key)
  loading.value = true
  const revision = recommendationRevision()
  const current = () => runs.isLatest(ticket) && props.active && owner.value === username && conditionKey.value === key && mayPoll()
  try {
    const data = await fetchRecommendation(username, CACHE_MODE, key, () => recommendApi.inspiration(temperatureC, date, place))
    if (!current()) return
    const next = { data, progress: { pages: new Map() } }
    displayed.value = { ...next, owner: username, key }
    if (revision === recommendationRevision()) {
      rememberRecommendation(username, CACHE_MODE, key, next, revision)
      rememberRun(data.view.runId)
    }
  } catch (e) { if (current()) error.value = e instanceof Error ? e.message : '今日灵感暂时不可用。' }
  finally { if (current()) loading.value = false }
}

function submit() {
  const key = conditionKey.value
  applied.value = { date: date.value || undefined, place: place.value || undefined }
  if (conditionKey.value === key && !loading.value) void load()
}

function expired(runId: string, foreground: boolean) {
  const result = displayed.value
  if (!result || result.data.view.runId !== runId) return
  const cached = getRecommendation<Result>(result.owner, CACHE_MODE, result.key)
  if (cached?.data.view.runId === runId) forgetRecommendation(result.owner, CACHE_MODE, result.key)
  if (foreground && result.key === conditionKey.value && !loading.value) void load()
}

watch([() => props.active, owner, conditionKey], ([active, username]) => {
  runs.next()
  loading.value = false
  if (displayed.value?.owner !== username) displayed.value = null
  if (active) void load()
}, { immediate: true })

onBeforeUnmount(() => { runs.next() })
</script>
<template>
  <div class="recommend-inspiration" aria-live="polite">
    <a-space wrap class="recommend-inspiration-conditions">
      <a-date-picker v-model:value="date" :locale="dateLocale" value-format="YYYY-MM-DD" placeholder="今天" aria-label="灵感日期" />
      <a-input v-model:value="place" :maxlength="40" placeholder="城市（默认常住城市）" aria-label="本次灵感城市" allow-clear />
      <a-button :loading="loading" @click="submit">查看灵感</a-button>
    </a-space>
    <a-alert v-if="error" type="warning" show-icon :message="error"><template #action><a-button size="small" @click="load()">重试</a-button></template></a-alert>
    <div v-if="loading && !data" class="recommend-cards"><a-skeleton v-for="i in 3" :key="i" active /></div>
    <template v-else-if="data">
      <div class="recommend-inspiration-summary">
        <span class="recommend-inspiration-count"><strong>{{ data.applicableTemplates }}</strong> 个搭法今天适用<small class="muted"> / 共 {{ data.approvedTemplates }} 个</small></span>
        <span v-if="data.view.intent.description" class="recommend-inspiration-intent">{{ data.view.intent.description }}</span>
      </div>
      <RecommendationGroup v-if="active && displayed && data.view.outfits.length" :key="data.view.runId" :view="data.view" :progress="displayed.progress" :active="!loading && displayed.key === conditionKey" :class="{ 'is-refreshing': loading }" renewable @expired="expired" @renew="load(true)" />
      <a-empty v-else-if="active" :description="data.view.emptyReason || '今天没有能套用的搭法。'" />
      <section v-if="data.gaps.length" class="recommend-gaps" aria-label="差一件就能穿">
        <h4><BulbOutlined /> 差一件就能穿</h4>
        <ul>
          <li v-for="g in data.gaps" :key="g.templateId">
            <span class="recommend-gap-hint"><a-tag v-if="g.kind === 'TREND'" color="magenta">流行</a-tag>{{ g.hint }}</span>
            <small v-if="g.have.length" class="muted">已有：{{ g.have.join('、') }}</small>
          </li>
        </ul>
      </section>
      <p v-if="data.audienceSet === false" class="muted recommend-inspiration-meta">想要更合适的灵感？<RouterLink to="/settings?section=style">设置风格年龄感与着装取向</RouterLink>（都可不填）</p>
    </template>
  </div>
</template>
