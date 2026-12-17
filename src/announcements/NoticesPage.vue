<script setup lang="ts">
// 公告（/notices、/notices/:id，设计 9.1）：消息中心的完整列表，未读带红点，点开看详情；/notices/:id 可直达，供按钮与分享链接用。
// 已结束的公告在这里留 30 天，标“已结束”。打开详情上报一次“阅读”。
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import './notice.css'
import PageTitle from '../shell/PageTitle.vue'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import NoticeButton from './NoticeButton.vue'
import NoticeTag from './NoticeTag.vue'
import { announcementApi } from './api'
import { currentPlatform } from './runtime'
import { useAnnouncementStore } from './store'
import { actionTarget, noticeDayText, noticeSummary, type InboxNotice } from './slots'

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
const open = (n: InboxNotice) => router.push(`/notices/${encodeURIComponent(n.id)}`)
const hasMore = computed(() => items.value.length < total.value)
const now = Date.now()
const filter = ref<'all' | 'unread'>('all')
const shown = computed(() => filter.value === 'unread' ? items.value.filter(n => !n.read) : items.value)
const unread = computed(() => store.unread)
// 列表底部的哨兵进入视口就自动加载下一页；“看更多”按钮留作后备。
const sentinel = ref<HTMLElement | null>(null)
let io: IntersectionObserver | undefined
watch(sentinel, el => {
  io?.disconnect()
  if (el && typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting) && hasMore.value && !loading.value && !loadingMore.value && !failed.value) void loadMore() }, { rootMargin: '160px' })
    io.observe(el)
  }
})
onBeforeUnmount(() => io?.disconnect())
</script>
<template>
  <PageTitle title="公告" />
  <div class="notices">
    <Transition name="nv" mode="out-in">
      <div v-if="id" key="detail" class="nv-pane">
        <button type="button" class="nv-back" @click="router.push('/notices')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>公告</button>
        <div v-if="detailState === 'loading' || detailState === 'idle'" class="sk-detail" aria-hidden="true"><i class="sk sk-img" /><i class="sk sk-line w30" /><i class="sk sk-line w70 tall" /><i class="sk sk-line" /><i class="sk sk-line" /><i class="sk sk-line w50" /></div>
        <div v-else-if="detailState === 'missing'" class="nv-state"><p class="nv-state-title">这条公告已经看不到了</p><NoticeButton variant="secondary" @click="router.push('/notices')">回到公告</NoticeButton></div>
        <div v-else-if="detailState === 'error'" class="nv-state"><p class="nv-state-title">公告没能打开，稍后再试</p><NoticeButton variant="secondary" @click="loadDetail()">重试</NoticeButton></div>
        <template v-else-if="detail">
          <p v-if="detail.ended" class="nv-ended">这条公告已结束</p>
          <NoticeBody :notice="detail">
            <template v-if="hasAction && !detail.ended" #actions><div class="nv-actions"><NoticeActionButton :notice="detail" slot-key="INBOX" /></div></template>
          </NoticeBody>
        </template>
      </div>
      <div v-else key="list" class="nv-pane">
        <div v-if="loading" class="nl-list" aria-hidden="true"><div v-for="k in 4" :key="k" class="nl-card sk-card"><div class="sk-copy"><i class="sk sk-line w30" /><i class="sk sk-line w70 tall" /><i class="sk sk-line" /></div></div></div>
        <div v-else-if="failed && !items.length" class="nv-state"><p class="nv-state-title">公告没能加载，稍后再试</p><NoticeButton variant="secondary" @click="loadMore(true)">重试</NoticeButton></div>
        <template v-else>
          <div v-if="items.length" class="nl-bar">
            <span class="nl-unread">{{ unread ? `${unread} 条未读` : '都看过了' }}</span>
            <div class="nl-seg" role="group">
              <button type="button" :class="{ on: filter === 'all' }" :aria-pressed="filter === 'all'" @click="filter = 'all'">全部</button>
              <button type="button" :class="{ on: filter === 'unread' }" :aria-pressed="filter === 'unread'" @click="filter = 'unread'">未读</button>
            </div>
          </div>
          <div v-if="!shown.length" class="nv-empty">
            <svg width="88" height="88" viewBox="0 0 88 88" fill="none" stroke="var(--muted-subtle)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 30l30 22 30-22" /><rect x="12" y="20" width="64" height="46" rx="8" /><path d="M12 62l22-18M76 62L54 44" /></svg>
            <p class="nv-empty-title">{{ items.length ? '都看过了' : '暂时没有公告' }}</p>
            <p class="nv-empty-sub">有新公告会出现在这里</p>
          </div>
          <div v-else class="nl-list">
            <button v-for="(n, i) in shown" :key="n.id" type="button" class="nl-card" :class="{ unread: !n.read, ended: n.ended, stagger: i < 8 }" :style="{ '--i': i }" @click="open(n)">
              <span class="nl-copy">
                <span class="nl-meta"><NoticeTag :level="n.level" /><NoticeTag v-if="n.ended" ended /><span class="nl-day">{{ noticeDayText(n.startsAtMs, now) }}</span><i v-if="!n.read" class="nl-dot" aria-label="未读" /></span>
                <span class="nl-title">{{ n.title }}</span>
                <span v-if="noticeSummary(n, 60)" class="nl-summary">{{ noticeSummary(n, 60) }}</span>
              </span>
              <img v-if="n.thumbUrl" class="nl-thumb" :src="n.thumbUrl" alt="" loading="lazy" />
            </button>
          </div>
          <div v-if="hasMore" ref="sentinel" class="nl-more">
            <NoticeButton v-if="!failed" variant="secondary" size="small" @click="loadMore()">{{ loadingMore ? '正在加载…' : '看更多' }}</NoticeButton>
          </div>
          <p v-if="failed && items.length" class="nl-fail">没能加载更多<NoticeButton variant="secondary" size="small" @click="loadMore()">重试</NoticeButton></p>
          <p v-else-if="items.length && !hasMore" class="nl-end">没有更多了</p>
        </template>
      </div>
    </Transition>
  </div>
</template>
<style scoped>
.notices { max-width: 720px; margin: 0 auto; }
.nv-pane { min-height: 40vh; }
.nv-back { display: inline-flex; align-items: center; gap: 4px; height: 44px; margin: 0 0 4px -8px; padding: 0 12px 0 8px; border: 0; border-radius: 12px; background: none; color: var(--muted-strong); font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
.nv-back:hover { background: var(--surface-alt); }
.nv-back:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }
.nv-ended { margin: 0 0 14px; padding: 10px 14px; border-radius: 12px; background: var(--surface-alt); color: var(--muted); font-size: 13px; }
.nv-actions { display: flex; }
.nv-state, .nv-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 56px 0 24px; text-align: center; }
.nv-state-title, .nv-empty-title { margin: 0; font-size: 15px; }
.nv-empty { gap: 6px; }
.nv-empty svg { margin-bottom: 6px; }
.nv-empty-sub { margin: 0; color: var(--muted); font-size: 13px; }

.nl-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 12px; }
.nl-unread { color: var(--muted); font-size: 13px; }
.nl-seg { display: flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--surface-alt); }
.nl-seg button { min-width: 56px; height: 30px; padding: 0 14px; border: 0; border-radius: 999px; background: none; color: var(--muted); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; transition: background-color 180ms, color 180ms, box-shadow 180ms; }
.nl-seg button.on { background: var(--surface); box-shadow: 0 1px 4px #0000001f, 0 0 0 1px var(--line); color: var(--ink); }
.nl-seg button:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }

.nl-list { display: flex; flex-direction: column; gap: 10px; }
.nl-card { display: flex; align-items: flex-start; gap: 12px; box-sizing: border-box; width: 100%; padding: 14px 16px; border: 0; border-radius: 18px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background-color 160ms, transform 120ms var(--notice-out); }
.nl-card:hover { background: var(--surface-alt); }
.nl-card:active { transform: scale(.985); }
.nl-card:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
.nl-card.ended { opacity: .62; }
.nl-card.stagger { animation: notice-rise 280ms var(--notice-out) both; animation-delay: calc(var(--i) * 30ms); }
.nl-copy { display: flex; flex: 1; flex-direction: column; gap: 6px; min-width: 0; }
.nl-meta { display: flex; align-items: center; gap: 8px; min-height: 18px; }
.nl-day { color: var(--muted); font-size: 12px; }
.nl-dot { flex: none; width: 7px; height: 7px; margin-left: auto; border-radius: 50%; background: var(--brand); }
.nl-title { display: -webkit-box; overflow: hidden; font-size: 16px; font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.nl-card.unread .nl-title { font-weight: 650; }
.nl-summary { display: -webkit-box; overflow: hidden; color: var(--muted); font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.nl-thumb { flex: none; width: 64px; height: 64px; border-radius: 12px; background: var(--surface-alt); object-fit: cover; }
.nl-more { display: flex; justify-content: center; min-height: 24px; padding: 14px 0 4px; }
.nl-end, .nl-fail { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 14px 0 4px; color: var(--muted-subtle); font-size: 12px; }
.nl-fail { color: var(--muted); font-size: 13px; }

.sk { display: block; border-radius: 8px; background: linear-gradient(100deg, var(--surface-alt) 30%, var(--line) 50%, var(--surface-alt) 70%) 120% 0 / 220% 100%; animation: notice-shimmer 1.4s linear infinite; }
.sk-card { cursor: default; }
.sk-card:hover { background: var(--surface); }
.sk-copy { display: flex; flex: 1; flex-direction: column; gap: 10px; }
.sk-line { height: 12px; }
.sk-line.tall { height: 18px; }
.sk-line.w30 { width: 30%; } .sk-line.w50 { width: 50%; } .sk-line.w70 { width: 70%; }
.sk-detail { display: flex; flex-direction: column; gap: 12px; padding-top: 6px; }
.sk-img { height: 160px; border-radius: 16px; }

.nv-enter-active, .nv-leave-active { transition: opacity 220ms ease, transform 220ms var(--notice-out); }
.nv-enter-from { opacity: 0; transform: translateX(12px); }
.nv-leave-to { opacity: 0; transform: translateX(-12px); }
@media (max-width: 767px) { .nv-actions > :deep(.nbtn) { width: 100%; } }
@media (prefers-reduced-motion: reduce) {
  .sk { animation: none !important; }
  .nv-enter-active, .nv-leave-active { transition: opacity 150ms linear !important; }
  .nv-enter-from, .nv-leave-to { transform: none; }
}
</style>
