<script setup lang="ts">
// 公告（/notices、/notices/:id，设计 9.1）：消息中心的完整列表，未读带红点，点开看详情；/notices/:id 可直达，供按钮与分享链接用。
// 已结束的公告在这里留 30 天，标“已结束”。打开详情上报一次“阅读”。
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeftOutlined } from '@ant-design/icons-vue'
import PageTitle from '../shell/PageTitle.vue'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import NoticeTag from './NoticeTag.vue'
import { announcementApi } from './api'
import { currentPlatform } from './runtime'
import { useAnnouncementStore } from './store'
import { actionTarget, noticeSummary, type InboxNotice } from './slots'

const route = useRoute(), router = useRouter(), store = useAnnouncementStore()
const SIZE = 20
const items = ref<InboxNotice[]>([])
const total = ref(0)
const loading = ref(true), loadingMore = ref(false), failed = ref(false)
let page = 0
const id = computed(() => typeof route.params.id === 'string' ? route.params.id : '')

async function loadMore(first = false) {
  if (first) { page = 0; items.value = []; loading.value = true } else loadingMore.value = true
  failed.value = false
  try {
    const result = await announcementApi.list(currentPlatform(), page + 1, SIZE)
    page = result.page; total.value = result.total
    items.value = [...items.value, ...result.items.filter(n => !items.value.some(m => m.id === n.id))]
  } catch { failed.value = true }
  finally { loading.value = false; loadingMore.value = false }
}

const detail = ref<InboxNotice | null>(null)
const detailState = ref<'idle' | 'loading' | 'ok' | 'missing' | 'error'>('idle')
async function loadDetail() {
  if (!id.value) { detailState.value = 'idle'; detail.value = null; return }
  const asked = id.value
  detailState.value = 'loading'
  try {
    const found = await announcementApi.get(currentPlatform(), asked)
    if (asked !== id.value) return
    detail.value = found
    detailState.value = found ? 'ok' : 'missing'
    if (found) { store.reportRead(found, 'INBOX'); const row = items.value.find(n => n.id === found.id); if (row) row.read = true }
  } catch { detailState.value = 'error' }
}
watch(id, () => { void loadDetail() }, { immediate: true })
onMounted(() => { void loadMore(true) })
const hasAction = computed(() => actionTarget(detail.value?.action?.url).kind !== 'none')
const dayText = (ms: number) => ms ? new Date(ms).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) : ''
const open = (n: InboxNotice) => router.push(`/notices/${encodeURIComponent(n.id)}`)
const hasMore = computed(() => items.value.length < total.value)
</script>
<template>
  <PageTitle title="公告" />
  <div class="notices">
    <template v-if="id">
      <a-button type="text" class="notices-back" @click="router.push('/notices')"><ArrowLeftOutlined /> 公告</a-button>
      <a-skeleton v-if="detailState === 'loading' || detailState === 'idle'" active :paragraph="{ rows: 5 }" />
      <a-empty v-else-if="detailState === 'missing'" description="这条公告已经看不到了" />
      <a-alert v-else-if="detailState === 'error'" type="error" message="公告没能打开，稍后再试" show-icon />
      <template v-else-if="detail">
        <a-alert v-if="detail.ended" type="info" message="这条公告已结束" show-icon class="notices-ended" />
        <NoticeBody :notice="detail">
          <template v-if="hasAction && !detail.ended" #actions><NoticeActionButton :notice="detail" slot-key="INBOX" /></template>
        </NoticeBody>
      </template>
    </template>
    <template v-else>
      <a-skeleton v-if="loading" active :paragraph="{ rows: 5 }" />
      <a-alert v-else-if="failed && !items.length" type="error" message="公告没能加载，稍后再试" show-icon />
      <a-empty v-else-if="!items.length" description="暂时没有公告" />
      <div v-else class="notices-list">
        <a-button v-for="n in items" :key="n.id" type="text" block class="notices-row" :class="{ unread: !n.read, ended: n.ended }" @click="open(n)">
          <span class="notices-copy">
            <span class="notices-title"><NoticeTag :level="n.level" /><b>{{ n.title }}</b><i v-if="!n.read" class="notices-dot" aria-label="未读" /><a-tag v-if="n.ended" :bordered="false" class="notices-end">已结束</a-tag></span>
            <span v-if="noticeSummary(n, 60)" class="notices-summary">{{ noticeSummary(n, 60) }}</span>
          </span>
          <small class="notices-day">{{ dayText(n.startsAtMs) }}</small>
        </a-button>
        <a-button v-if="hasMore" block :loading="loadingMore" class="notices-more" @click="loadMore()">看更多</a-button>
        <a-alert v-if="failed" type="warning" message="没能加载更多，稍后再试" show-icon />
      </div>
    </template>
  </div>
</template>
<style scoped>
.notices { max-width: 720px; margin: 0 auto; }
.notices-back.ant-btn { margin: 0 0 8px -10px; color: var(--muted-strong); }
.notices-ended { margin-bottom: 12px; }
.notices-list { overflow: hidden; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.notices-row.ant-btn { display: flex; align-items: flex-start; gap: 12px; width: 100%; height: auto; min-height: 64px; padding: 12px 14px; border-radius: 0; text-align: left; white-space: normal; }
.notices-list .notices-row.ant-btn + .notices-row.ant-btn { box-shadow: inset 0 1px 0 var(--line); }
.notices-row.ended { color: var(--muted); }
.notices-copy { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; }
.notices-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.notices-title b { min-width: 0; overflow: hidden; font-size: 15px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.notices-summary { color: var(--muted); font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
.notices-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--info); }
.notices-end { flex: none; margin: 0; font-size: 11px; }
.notices-day { flex: none; padding-top: 2px; color: var(--muted-subtle); font-size: 12px; }
.notices-more.ant-btn { height: 44px; border-radius: 0; }
</style>
