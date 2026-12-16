<script setup lang="ts">
// “我的”顶部的穿搭日历卡片：本月已记几天，加最近一次穿的那套的小图。加载失败时只显示入口，不报错。
import { computed, onMounted, ref } from 'vue'
import { CalendarOutlined, RightOutlined } from '@ant-design/icons-vue'
import { wearLogApi } from '../services/wearLogs'
import { thumbUrl } from '../services/urls'
import { monthOf, summarize, todayShanghai, type WearLog } from './calendar'

const logs = ref<WearLog[] | null>(null)
const days = computed(() => logs.value ? summarize(logs.value).days : null)
const latest = computed(() => logs.value?.length ? logs.value[logs.value.length - 1]! : null)
const pics = computed(() => latest.value?.garments.filter(g => g.status !== 'GONE' && g.displayUrl).slice(0, 3) ?? [])
onMounted(() => { wearLogApi.month(monthOf(todayShanghai())).then(list => { logs.value = list }).catch(() => { logs.value = null }) })
</script>

<template>
  <RouterLink to="/calendar" class="cal-card" aria-label="打开穿搭日历">
    <CalendarOutlined class="cal-card-icon" />
    <span class="cal-card-text"><b>穿搭日历</b><small>{{ days === null ? '看看每天穿了什么' : days ? `本月已记 ${days} 天` : '这个月还没有记录' }}</small></span>
    <span v-if="pics.length" class="cal-card-pics"><img v-for="g in pics" :key="g.id" v-image-loading :src="thumbUrl(g.displayUrl, 96)" alt="" draggable="false" loading="lazy" /></span>
    <RightOutlined class="cal-card-arrow" />
  </RouterLink>
</template>

<style scoped>
.cal-card { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; padding: 12px 14px; border-radius: 16px; color: var(--ink); background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.cal-card-icon { font-size: 20px; color: var(--muted-strong); }
.cal-card-text { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.cal-card-text b { font-size: 15px; font-weight: 600; }
.cal-card-text small { font-size: 12px; color: var(--muted); }
.cal-card-pics { display: flex; gap: 2px; }
.cal-card-pics img { width: 32px; height: 40px; object-fit: contain; border-radius: 6px; background: var(--surface-alt); }
.cal-card-arrow { font-size: 12px; color: var(--muted-subtle); }
</style>
