<script setup lang="ts">
// 等待时间提示：每秒刷新，只显示预计剩余时间，不画进度条或百分比。
// 剩余用完仍没好显示“比平时久一点，还在做”；超过 slowSeconds 后文案由使用方通过 slow-text 或 slot 给出。
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { etaView } from '../../domain/eta'

const props = defineProps<{ startedAt: number; seconds: number; slowSeconds: number; slowText?: string }>()
const now = ref(Date.now())
let timer = 0
onMounted(() => { timer = window.setInterval(() => { now.value = Date.now() }, 1000) })
onBeforeUnmount(() => clearInterval(timer))
const view = computed(() => etaView(props.startedAt, now.value, props.seconds, props.slowSeconds))
</script>

<template>
  <span class="eta-hint" :class="`is-${view.phase}`">
    <template v-if="view.phase !== 'slow'">{{ view.text }}</template>
    <slot v-else>{{ slowText }}</slot>
  </span>
</template>

<style scoped>
.eta-hint { font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) { .eta-hint { transition: none; animation: none; } }
</style>
