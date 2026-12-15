<script setup lang="ts">
// 穿搭日历（server 设计 2026-12-16-穿搭日历，#314）：按月看每天穿了什么，点某一天看记录，可补记、修改、删除（删后 5 秒内可撤销）。
// 全程零模型调用；备注与场合只给自己看。删除是前端延迟提交：删掉后先从界面收起，5 秒后才真正请求服务端，期间可撤销。
import { computed, h, onBeforeUnmount, ref, watch } from 'vue'
import { App, Button } from 'ant-design-vue'
import { LeftOutlined, RightOutlined } from '@ant-design/icons-vue'
import { useRoute, useRouter } from 'vue-router'
import PageTitle from '../shell/PageTitle.vue'
import MonthGrid from '../calendar/MonthGrid.vue'
import DayDrawer from '../calendar/DayDrawer.vue'
import WearEditor from '../calendar/WearEditor.vue'
import { canBackfill, canGoNext, groupByDay, monthOf, monthRange, parseMonth, shiftMonth, summarize, swipeMonth, todayShanghai, type WearLog } from '../calendar/calendar'
import { wearLogApi } from '../services/wearLogs'
import { track } from '../services/analytics'
import { playSound } from '../services/sound'
import { thumbUrl } from '../services/urls'

const UNDO_MS = 5000
const route = useRoute(), router = useRouter()
const { message, notification } = App.useApp()
const today = ref(todayShanghai())
const rawMonth = typeof route.query.month === 'string' ? route.query.month : ''
const month = ref(parseMonth(rawMonth) && rawMonth <= monthOf(today.value) ? rawMonth : monthOf(today.value))
const garmentFilter = computed(() => typeof route.query.garment === 'string' ? route.query.garment : '')
const logs = ref<WearLog[]>([])
const loading = ref(true)
const error = ref('')
const pending = new Map<string, { log: WearLog; timer: number }>()
const pendingTick = ref(0)
const drawerDate = ref('')

const visible = computed(() => { void pendingTick.value; return logs.value.filter(log => !pending.has(log.id)) })
const byDay = computed(() => groupByDay(visible.value))
const summary = computed(() => summarize(visible.value))
const title = computed(() => { const p = parseMonth(month.value)!; return `${p.year}年${p.month}月` })
const filterGarment = computed(() => visible.value.flatMap(l => l.garments).find(g => g.id === garmentFilter.value))
const filterCount = computed(() => summary.value.counts[garmentFilter.value] ?? 0)

let loadToken = 0
async function load(fresh = false) {
  const token = ++loadToken, target = month.value
  loading.value = true; error.value = ''
  try {
    const list = await wearLogApi.month(target, { fresh })
    if (token === loadToken) logs.value = list
  } catch (cause) {
    if (token === loadToken) { error.value = cause instanceof Error ? cause.message : '日历没有加载出来。'; logs.value = [] }
  } finally { if (token === loadToken) loading.value = false }
}
watch(month, () => { drawerDate.value = ''; void load() }, { immediate: true })

function go(delta: number) {
  if (delta > 0 && !canGoNext(month.value, today.value)) return
  month.value = shiftMonth(month.value, delta)
  void router.replace({ query: { ...route.query, month: month.value } })
}
let touch: { x: number; y: number } | null = null
const onTouchStart = (event: TouchEvent) => { const t = event.touches[0]; touch = t ? { x: t.clientX, y: t.clientY } : null }
const onTouchEnd = (event: TouchEvent) => {
  const t = event.changedTouches[0]
  if (touch && t) { const dir = swipeMonth(t.clientX - touch.x, t.clientY - touch.y); if (dir) go(dir) }
  touch = null
}
function clearFilter() { const { garment: _garment, ...rest } = route.query; void router.replace({ query: rest }) }

const drawerLogs = computed(() => byDay.value.get(drawerDate.value) ?? [])
function openDay(date: string) { drawerDate.value = date }

const editorOpen = ref(false)
const editorLog = ref<WearLog | null>(null)
const editorDate = ref('')
function backfillDate() {
  if (monthOf(today.value) === month.value) return today.value
  return monthRange(month.value).to
}
function openEditor(log: WearLog | null, date: string) {
  if (!log && !canBackfill(date, today.value)) { message.warning('只能记今天和一年内的日子'); return }
  editorLog.value = log; editorDate.value = date; editorOpen.value = true
}
async function onSaved(date: string) {
  editorOpen.value = false
  await load(true)
  if (monthOf(date) !== month.value) { month.value = monthOf(date); void router.replace({ query: { ...route.query, month: month.value } }) }
  if (drawerDate.value || monthOf(date) === month.value) drawerDate.value = date
  message.success('记下来了')
}

function commitDelete(id: string) {
  const entry = pending.get(id)
  if (!entry) return
  window.clearTimeout(entry.timer)
  wearLogApi.remove(id, entry.log.wornOn).then(() => {
    track('wear_log_edit', { action: 'delete' })
    pending.delete(id); logs.value = logs.value.filter(l => l.id !== id)
  }).catch(cause => {
    pending.delete(id); pendingTick.value++
    message.error(cause instanceof Error ? cause.message : '没有删掉，请再试一次。')
  })
}
function remove(log: WearLog) {
  playSound('tick')
  const key = `wear-undo-${log.id}`
  const timer = window.setTimeout(() => { notification.destroy(key); commitDelete(log.id) }, UNDO_MS)
  pending.set(log.id, { log, timer }); pendingTick.value++
  notification.open({
    key, message: '已删掉这套记录', duration: UNDO_MS / 1000, placement: 'bottom',
    btn: h(Button, { type: 'link', size: 'small', onClick: () => undo(log.id, key) }, () => '撤销'),
  })
}
function undo(id: string, key: string) {
  const entry = pending.get(id)
  if (entry) { window.clearTimeout(entry.timer); pending.delete(id); pendingTick.value++ }
  notification.destroy(key)
}
// 离开页面时还在等待的删除立即提交，不让用户以为删了却还在。
onBeforeUnmount(() => { for (const id of [...pending.keys()]) commitDelete(id) })
</script>

<template>
  <PageTitle title="穿搭日历" />
  <div class="cal-page">
    <header class="cal-bar">
      <a-button type="text" shape="circle" aria-label="上个月" @click="go(-1)"><LeftOutlined /></a-button>
      <h2>{{ title }}</h2>
      <a-button type="text" shape="circle" aria-label="下个月" :disabled="!canGoNext(month, today)" @click="go(1)"><RightOutlined /></a-button>
      <a-button class="cal-add" size="small" @click="openEditor(null, backfillDate())">补记一天</a-button>
    </header>

    <a-tag v-if="garmentFilter" closable class="cal-filter" @close="clearFilter">只看这件{{ filterGarment?.name ? `：${filterGarment.name}` : '' }}</a-tag>

    <a-alert v-if="error" type="warning" show-icon :message="error"><template #action><a-button size="small" @click="load(true)">重新加载</a-button></template></a-alert>
    <div class="cal-body" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd">
      <a-skeleton v-if="loading && !logs.length" active :paragraph="{ rows: 6 }" />
      <MonthGrid v-else :month="month" :by-day="byDay" :today="today" :highlight="garmentFilter" @select="openDay" />
    </div>

    <a-empty v-if="!loading && !error && !visible.length" class="cal-empty-month" description="这个月还没有记录">
      <a-button type="primary" @click="openEditor(null, backfillDate())">补记一天</a-button>
    </a-empty>
    <section v-else-if="visible.length" class="cal-summary" aria-label="本月小结">
      <p><b>本月穿了 {{ summary.days }} 天</b><span v-if="garmentFilter"> · 这件本月穿了 {{ filterCount }} 次</span></p>
      <div v-if="summary.top.length" class="cal-top">
        <span class="cal-top-label">穿得最多</span>
        <span v-for="item in summary.top" :key="item.garment.id" class="cal-top-item">
          <img v-if="item.garment.displayUrl" v-image-loading :src="thumbUrl(item.garment.displayUrl, 120)" :alt="item.garment.name || '衣物'" draggable="false" loading="lazy" /><em>{{ item.count }} 次</em>
        </span>
      </div>
    </section>

    <DayDrawer :open="!!drawerDate" :date="drawerDate" :logs="drawerLogs" :today="today" @close="drawerDate = ''" @edit="log => openEditor(log, log.wornOn)" @remove="remove" @add="openEditor(null, drawerDate)" />
    <WearEditor :open="editorOpen" :log="editorLog" :date="editorDate" :today="today" @close="editorOpen = false" @saved="onSaved" />
  </div>
</template>

<style scoped>
.cal-page { display: flex; flex-direction: column; gap: 14px; max-width: 560px; margin: 0 auto; padding: 8px 12px 96px; }
.cal-bar { display: flex; align-items: center; gap: 4px; }
.cal-bar h2 { flex: 1; margin: 0; font-size: 18px; font-weight: 600; text-align: center; font-variant-numeric: tabular-nums; }
.cal-add { margin-left: 4px; }
.cal-filter { align-self: flex-start; }
.cal-body { touch-action: pan-y; }
.cal-empty-month { padding: 16px 0; }
.cal-summary { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 14px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.cal-summary p { margin: 0; font-size: 14px; color: var(--muted-strong); }
.cal-summary b { color: var(--ink); }
.cal-top { display: flex; align-items: center; gap: 12px; }
.cal-top-label { font-size: 12px; color: var(--muted); }
.cal-top-item { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 48px; }
.cal-top-item img { width: 48px; height: 58px; border-radius: 8px; object-fit: contain; background: var(--surface-alt); }
.cal-top-item em { font-style: normal; font-size: 11px; color: var(--muted); }
</style>
