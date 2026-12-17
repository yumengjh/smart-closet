<script setup lang="ts">
import { computed } from 'vue'
import { levelLabel, type NoticeLevel } from './slots'

/** 级别小标签（自制）：新功能 / 活动 / 重要；一般公告不显示；ended 显示“已结束”。 */
const props = defineProps<{ level?: NoticeLevel; ended?: boolean }>()
const label = computed(() => props.ended ? '已结束' : levelLabel(props.level ?? 'INFO'))
</script>
<template><span v-if="label" class="notice-tag" :class="ended ? 'ended' : (level ?? 'INFO').toLowerCase()">{{ label }}</span></template>
<style scoped>
.notice-tag { display: inline-flex; flex: none; align-items: center; height: 18px; padding: 0 6px; border-radius: 6px; font-size: 11px; font-weight: 600; line-height: 1; white-space: nowrap; }
.feature { background: var(--accent-soft); color: var(--brand); }
.event { background: color-mix(in srgb, var(--mint) 12%, transparent); color: var(--mint); }
.important { background: var(--warning-bg); color: var(--warning); }
.ended { background: var(--surface-alt); color: var(--muted); }
</style>
