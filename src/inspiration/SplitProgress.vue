<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { ref } from 'vue'
import { inspirationApi, type InspirationSplit } from '../services/inspirations'
import { playSound } from '../services/sound'

/** 这张收藏最近一条“整套收下”的进度：整理中每 5 秒刷新，页面隐藏或离开时停；已存成搭配时给出入口。 */
const props = defineProps<{ inspirationId: string; refreshKey?: number }>()
const latest = ref<InspirationSplit | null>(null)
let timer = 0
let wasPending = false

const ms = (value: number | string | null) => value == null ? 0 : typeof value === 'number' ? value : Date.parse(value)
const shown = computed(() => {
  const split = latest.value
  if (!split) return null
  if (split.status === 'SAVED' && Date.now() - (ms(split.finishedAt) || ms(split.createdAt)) > 86_400_000) return null
  return split
})
const count = (state: string) => latest.value?.pieces.filter(piece => piece.state === state).length ?? 0
const total = computed(() => latest.value?.pieces.length ?? 0)
const percent = computed(() => total.value ? Math.round((total.value - count('PENDING')) / total.value * 100) : 0)

function stop() { window.clearTimeout(timer); timer = 0 }
async function refresh() {
  stop()
  try {
    const list = await inspirationApi.splits(props.inspirationId)
    latest.value = list[0] ?? null
  } catch { /* 进度拿不到不打扰 */ }
  const status = latest.value?.status
  if (wasPending && status === 'SAVED') playSound('success')
  else if (wasPending && status === 'FAILED') playSound('error')
  wasPending = status === 'PENDING'
  if (wasPending && !document.hidden) timer = window.setTimeout(() => void refresh(), 5000)
}
function visibility() { if (document.hidden) stop(); else void refresh() }
onMounted(() => { void refresh(); document.addEventListener('visibilitychange', visibility) })
onUnmounted(() => { stop(); document.removeEventListener('visibilitychange', visibility) })
watch(() => [props.inspirationId, props.refreshKey], () => void refresh())
</script>

<template>
  <section v-if="shown" class="sp" role="status" aria-live="polite" aria-label="整套收下的进度">
    <template v-if="shown.status === 'PENDING'">
      <b>正在整理：已好 {{ count('READY') }} 件，还在整理 {{ count('PENDING') }} 件<template v-if="count('FAILED')">，没收成 {{ count('FAILED') }} 件</template></b>
      <a-progress :percent="percent" :show-info="false" size="small" />
      <small>可以先离开，好了会自动存成搭配</small>
    </template>
    <template v-else-if="shown.status === 'SAVED'">
      <b>已存成搭配「{{ shown.name }}」</b>
      <RouterLink v-if="shown.outfitId" :to="`/outfits/${shown.outfitId}`">打开这套搭配</RouterLink>
      <small v-if="count('FAILED')">有 {{ count('FAILED') }} 件没收成</small>
    </template>
    <b v-else>这套没有收成，可以再试一次</b>
  </section>
</template>

<style scoped>
.sp { display: grid; gap: 6px; padding: 12px 14px; border-radius: 14px; background: var(--surface-alt); }
.sp b { color: var(--ink); font-size: 14px; font-weight: 600; }
.sp small { color: var(--muted); font-size: 12px; }
.sp a { justify-self: start; font-size: 13px; }
</style>
