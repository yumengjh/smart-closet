<script lang="ts">
import type { RecommendationView } from './types'

export type RecommendationProgress = {
  grouped?: RecommendationView
  pages: Map<string, Pick<RecommendationView, 'outfits' | 'hasMore'>>
  expired?: boolean
}
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { sceneView } from './situation'
import SituationEcho from './SituationEcho.vue'
import { App } from 'ant-design-vue'
import { useRouter } from 'vue-router'
import { ReloadOutlined } from '@ant-design/icons-vue'
import { accountEpoch, mayPoll } from '../domain/accountSession'
import { ApiError } from '../domain/apiError'
import { useClosetStore } from '../stores/closet'
import { playSound } from '../services/sound'
import RecommendationCard from './RecommendationCard.vue'
import RecommendationDetailModal from './RecommendationDetailModal.vue'
import RecommendNotices from './RecommendNotices.vue'
import { recommendApi } from './api'
import { fetchRecommendation } from './session'
import { openInWorkspace } from './workspace'
import { OCCASIONS } from './types'

/** Cards + detail modal + 换一批 for one recommendation run; the same block is used on the page and in the assistant. */
const props = withDefaults(defineProps<{ view: RecommendationView; dense?: boolean; active?: boolean; renewable?: boolean; progress?: RecommendationProgress }>(), { dense: false, active: true })
const emit = defineEmits<{ expired: [runId: string, foreground: boolean]; renew: [] }>()
const { message } = App.useApp()
const router = useRouter(); const closet = useClosetStore()
const localProgress = reactive<RecommendationProgress>({ pages: new Map() })
const progress = computed(() => props.progress ?? localProgress)
const grouped = computed(() => {
  const saved = progress.value.grouped
  return props.view.pendingGroups && saved?.runId === props.view.runId ? saved : props.view
})
const page = computed(() => progress.value.pages.get(props.view.runId) ?? props.view)
const outfits = computed(() => page.value.outfits)
const hasMore = computed(() => page.value.hasMore && !progress.value.expired)
const groupError = ref('')
const groupRetryable = ref(true)
const detailOpen = ref(false); const detailIndex = ref(0); const loadingMore = ref(false)
let poll: ReturnType<typeof setTimeout> | undefined
let polling = false
let disposed = false

function expired(cause: unknown) {
  return cause instanceof ApiError && (cause.status === 410 || cause.code === 'WARDROBE_CHANGED' || cause.code === 'RECOMMENDATION_NOT_FOUND')
}

function reportExpired(state: RecommendationProgress, runId: string, foreground: boolean) {
  if (state.expired) return
  state.expired = true
  if (!disposed && props.view.runId === runId) emit('expired', runId, foreground && props.active)
}

function scheduleGroups() {
  clearTimeout(poll)
  if (!disposed && props.active && mayPoll() && !polling && grouped.value.pendingGroups && !groupError.value && !progress.value.expired) {
    poll = setTimeout(loadGroups, 1000)
  }
}

async function loadGroups() {
  const username = closet.user?.username
  if (!props.active || !username || !mayPoll() || polling || progress.value.expired) return
  clearTimeout(poll)
  const runId = props.view.runId
  const epoch = accountEpoch()
  const state = progress.value
  const current = () => !disposed && props.active && props.view.runId === runId && accountEpoch() === epoch
  polling = true
  groupError.value = ''
  try {
    const next = await fetchRecommendation(username, 'groups', runId, () => recommendApi.groups(runId))
    if (current()) state.grouped = next
  } catch (cause) {
    if (accountEpoch() !== epoch) return
    const gone = expired(cause)
    if (gone) reportExpired(state, runId, false)
    if (!current()) return
    groupError.value = cause instanceof Error ? cause.message : '其余场景暂时无法加载。'
    groupRetryable.value = !gone && !(cause instanceof ApiError && cause.code === 'GROUP_RECOMMENDATION_FAILED')
  } finally {
    polling = false
    scheduleGroups()
  }
}

watch([() => props.active, () => props.view.runId], ([active]) => {
  if (!active) detailOpen.value = false
  scheduleGroups()
}, { immediate: true })
onBeforeUnmount(() => { disposed = true; clearTimeout(poll) })

function openDetail(i: number) { if (props.active) { detailIndex.value = i; detailOpen.value = true; playSound('rise') } }
async function more() {
  const username = closet.user?.username
  if (!props.active || !username || !mayPoll() || loadingMore.value || !hasMore.value) return
  const runId = props.view.runId
  const epoch = accountEpoch()
  const state = progress.value
  const current = () => !disposed && props.active && props.view.runId === runId && accountEpoch() === epoch
  loadingMore.value = true
  try {
    const next = await fetchRecommendation(username, 'more', runId, () => recommendApi.more(runId, 3))
    if (accountEpoch() !== epoch || state.expired) return
    if (!next.outfits.length) {
      const last = state.pages.get(runId)?.outfits ?? props.view.outfits
      state.pages.set(runId, { outfits: last, hasMore: false })
      if (current()) message.info('没有更多不同的搭配了。')
      return
    }
    state.pages.set(runId, { outfits: next.outfits, hasMore: next.hasMore })
    if (current()) playSound('tap')
  } catch (e) {
    if (accountEpoch() !== epoch) return
    if (current()) message.warning(e instanceof Error ? e.message : '换一批失败。')
    if (expired(e)) reportExpired(state, runId, true)
  } finally { loadingMore.value = false }
}
async function workspace(i: number) {
  if (!props.active) return
  try { await openInWorkspace(router, (closet.user?.username ?? 'guest'), outfits.value[i], props.view.runId) }
  catch (e) { message.error(e instanceof Error ? e.message : '没能打开到搭配编辑。') }
}
function replace(i: number, outfit: typeof outfits.value[number]) {
  const next = [...outfits.value]
  next[i] = outfit
  progress.value.pages.set(props.view.runId, { outfits: next, hasMore: hasMore.value })
}
</script>
<template>
  <div class="recommend-group" :class="{ 'is-dense': dense }">
    <SituationEcho :situation="view.intent.situation" private-visible />
    <template v-if="grouped.groups?.length">
      <section v-for="group in grouped.groups.slice(0, 3)" :key="group.runId" class="recommend-scene-group">
        <h3>{{ group.label }}</h3>
        <RecommendationGroup :view="sceneView(view, group)" :dense="dense" :active="active" :progress="progress" :renewable="renewable" @expired="(_, foreground) => emit('expired', view.runId, foreground)" @renew="emit('renew')" />
      </section>
      <p v-for="item in grouped.unsuitable || []" :key="item.occasion" class="muted">{{ OCCASIONS.find(option => option.value === item.occasion)?.label || '其他场景' }} · {{ item.reason }}</p>
    </template>
    <template v-else>
    <a-empty v-if="!outfits.length" :description="view.emptyReason || '当前条件下没有可靠组合。'"><a-button @click="router.push('/add')">去添加衣物</a-button></a-empty>
    <div v-else class="recommend-cards" role="list">
      <RecommendationCard v-for="(o, i) in outfits" :key="o.key" role="listitem" :outfit="o" @open="openDetail(i)" @workspace="workspace(i)" />
    </div>
    <div v-if="outfits.length" class="recommend-group-footer"><small class="muted">按“{{ view.intent.description }}”计算 · 规则打分，不调用大模型</small><a-button size="small" :loading="loadingMore" :disabled="!active || (!hasMore && !renewable)" @click="hasMore ? more() : emit('renew')"><ReloadOutlined />{{ hasMore || !renewable ? '换一批' : progress.expired ? '重新推荐' : '再来一批' }}</a-button></div>
    <RecommendNotices :items="[...view.limits, ...view.notes]" />
    <RecommendationDetailModal v-model:open="detailOpen" v-model:index="detailIndex" :run-id="view.runId" :outfits="outfits" :intent="view.intent.description" @replace="replace" />
    </template>
    <a-spin v-if="active && grouped.pendingGroups && !groupError && !progress.expired" size="small" tip="正在补齐其他场景" />
    <a-alert v-if="groupError" type="warning" :message="groupError"><template #action><a-button v-if="groupRetryable || renewable" size="small" :disabled="!active" @click="groupRetryable ? loadGroups() : emit('renew')">{{ groupRetryable ? '重试' : '重新推荐' }}</a-button></template></a-alert>
  </div>
</template>
