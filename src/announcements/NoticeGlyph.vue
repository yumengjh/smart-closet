<script setup lang="ts">
import type { NoticeLevel } from './slots'

/** 级别图标（内联 SVG，描边 1.6）：一般是喇叭，新功能是闪光星，活动是礼盒，重要是圆形感叹号。颜色跟随 currentColor。 */
withDefaults(defineProps<{ level: NoticeLevel; size?: number }>(), { size: 16 })
</script>
<template>
  <svg class="notice-glyph" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="level === 'FEATURE'"><path d="M11 3c.6 4.6 2.6 6.6 7 7.2-4.4.6-6.4 2.6-7 7.2-.6-4.6-2.6-6.6-7-7.2C8.4 9.6 10.4 7.6 11 3z" /><path d="M19 15v4M17 17h4" /></template>
    <template v-else-if="level === 'EVENT'"><path d="M4 11h16v9H4z" /><path d="M3 7h18v4H3z" /><path d="M12 7v13" /><path d="M12 7c-.8-3-5-3.4-5-1.4 0 1.2 2.4 1.4 5 1.4zM12 7c.8-3 5-3.4 5-1.4 0 1.2-2.4 1.4-5 1.4z" /></template>
    <template v-else-if="level === 'IMPORTANT'"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.6h.01" /></template>
    <template v-else><path d="M4 10v4a1 1 0 0 0 1 1h2.2L14 19.5V4.5L7.2 9H5a1 1 0 0 0-1 1z" /><path d="M17.5 9.2a4 4 0 0 1 0 5.6" /></template>
  </svg>
</template>
<style scoped>
.notice-glyph { display: block; flex: none; }
</style>
