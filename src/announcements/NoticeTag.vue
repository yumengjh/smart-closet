<script setup lang="ts">
import { computed } from 'vue'
import { levelLabel, type NoticeLevel } from './slots'
/** 级别小标签：新功能 / 活动 / 重要；一般公告不显示。 */
const props = defineProps<{ level: NoticeLevel }>()
const label = computed(() => levelLabel(props.level))
const color = computed(() => props.level === 'IMPORTANT' ? 'warning' : props.level === 'EVENT' ? 'success' : 'processing')
</script>
<template><a-tag v-if="label" :bordered="false" :color="color" class="notice-tag">{{ label }}</a-tag></template>
<style scoped>
.notice-tag { flex: none; margin: 0; font-size: 11px; line-height: 18px; }
</style>
