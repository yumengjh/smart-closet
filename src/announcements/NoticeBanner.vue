<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import './notice.css'
import NoticeCard from './NoticeCard.vue'
import { useAnnouncementStore } from './store'

/**
 * 今天页、试穿页的横幅：原生横向滚动 + scroll-snap，露出下一张的边；多于一张时每 5 秒自动滑到下一张，
 * 手指触摸、悬停、聚焦、不在可视区、页面在后台时暂停，手动滑动后重新计时。减少动态效果时不自动轮播、指示条没有进度动画。
 */
const props = defineProps<{ slotKey: 'TODAY_BANNER' | 'TRY_BANNER' }>()
const store = useAnnouncementStore()
const items = computed(() => store.visibleFor(props.slotKey))
const keyOf = (n: { id: string; contentVersion: number }) => `${n.id}:${n.contentVersion}`

const section = ref<HTMLElement | null>(null), track = ref<HTMLElement | null>(null)
const active = ref(0), cycle = ref(0)
const hover = ref(false), focused = ref(false), touching = ref(false), pageHidden = ref(false), offscreen = ref(false), reduced = ref(false)
const paused = computed(() => hover.value || focused.value || touching.value || pageHidden.value || offscreen.value)
const DWELL_MS = 5000, STEP_MS = 100
let elapsed = 0, timer: ReturnType<typeof setInterval> | undefined, io: IntersectionObserver | undefined, motionQuery: MediaQueryList | undefined

function slides() { return Array.from(track.value?.children ?? []) as HTMLElement[] }
function nearest(): number {
  const el = track.value; if (!el) return 0
  const list = slides()
  if (el.scrollLeft >= el.scrollWidth - el.clientWidth - 2) return Math.max(0, list.length - 1)
  let best = 0, gap = Infinity
  list.forEach((s, i) => { const d = Math.abs(s.offsetLeft - el.offsetLeft - el.scrollLeft); if (d < gap) { gap = d; best = i } })
  return best
}
function goTo(i: number) {
  const el = track.value, target = slides()[i]; if (!el || !target) return
  const left = i === slides().length - 1 ? el.scrollWidth - el.clientWidth : target.offsetLeft - el.offsetLeft
  el.scrollTo({ left, behavior: reduced.value ? 'auto' : 'smooth' })
}
function onScroll() { const i = nearest(); if (i !== active.value) { active.value = i; elapsed = 0 } }
function restart() { elapsed = 0; cycle.value++ }
watch(active, () => { elapsed = 0; cycle.value++ })
watch(() => items.value.length, async length => { await nextTick(); if (active.value >= length) { active.value = 0; goTo(0) } })
function step() {
  if (reduced.value || paused.value || items.value.length < 2) return
  elapsed += STEP_MS
  if (elapsed >= DWELL_MS) { elapsed = 0; goTo((active.value + 1) % items.value.length) }
}
const onMotion = () => { reduced.value = Boolean(motionQuery?.matches) }
const onVisibility = () => { pageHidden.value = document.visibilityState !== 'visible' }
const onTouchEnd = () => { touching.value = false; restart() }
const onPointerEnter = (e: PointerEvent) => { if (e.pointerType === 'mouse') hover.value = true }

onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)'); onMotion(); motionQuery.addEventListener('change', onMotion)
  document.addEventListener('visibilitychange', onVisibility); onVisibility()
  timer = setInterval(step, STEP_MS)
})
watch(section, el => {
  io?.disconnect()
  if (el && typeof IntersectionObserver !== 'undefined') { io = new IntersectionObserver(entries => { offscreen.value = !entries[entries.length - 1]?.isIntersecting }); io.observe(el) }
})
onBeforeUnmount(() => {
  clearInterval(timer); io?.disconnect()
  motionQuery?.removeEventListener('change', onMotion); document.removeEventListener('visibilitychange', onVisibility)
})
</script>
<template>
  <section v-if="items.length" ref="section" class="nbn" aria-label="公告"
    @pointerenter="onPointerEnter" @pointerleave="hover = false" @focusin="focused = true" @focusout="focused = false">
    <div ref="track" class="nbn-track" :class="{ multi: items.length > 1 }" @scroll.passive="onScroll" @touchstart.passive="touching = true" @touchend="onTouchEnd" @touchcancel="onTouchEnd">
      <NoticeCard v-for="n in items" :key="keyOf(n)" class="nbn-slide" :notice="n" :slot-key="slotKey" @open="store.openDetail(n, slotKey)" @dismiss="store.dismiss(n, slotKey)" />
    </div>
    <div v-if="items.length > 1" class="nbn-dots">
      <button v-for="(n, i) in items" :key="keyOf(n)" type="button" class="nbn-dot" :class="{ on: i === active }" :aria-label="`${i + 1}/${items.length}`" @click="goTo(i)">
        <i v-if="i === active" :key="cycle" class="nbn-fill" :class="{ paused, still: reduced }" />
      </button>
    </div>
  </section>
</template>
<style scoped>
.nbn { margin: 0 0 14px; }
.nbn-track { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; overscroll-behavior-x: contain; }
.nbn-track::-webkit-scrollbar { display: none; }
.nbn-slide { flex: 0 0 100%; min-width: 0; scroll-snap-align: start; }
.nbn-track.multi .nbn-slide { flex-basis: calc(100% - 28px); }
.nbn-track.multi .nbn-slide:last-child { scroll-snap-align: end; }
.nbn-dots { display: flex; justify-content: center; gap: 2px; margin-top: 2px; }
.nbn-dot { position: relative; display: flex; align-items: center; width: 14px; height: 20px; padding: 0; border: 0; background: none; cursor: pointer; transition: width 240ms var(--notice-out); }
.nbn-dot::before { content: ''; position: absolute; top: 8px; left: 0; right: 0; height: 3px; border-radius: 2px; background: var(--line); }
.nbn-dot::after { content: ''; position: absolute; inset: -12px -3px; }
.nbn-dot.on { width: 22px; }
.nbn-dot:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; border-radius: 3px; }
.nbn-fill { position: absolute; top: 8px; left: 0; height: 3px; border-radius: 2px; background: var(--ink); animation: nbn-fill 5s linear forwards; }
.nbn-fill.paused { animation-play-state: paused; }
.nbn-fill.still { width: 100%; animation: none; }
@keyframes nbn-fill { from { width: 0; } to { width: 100%; } }
@media (prefers-reduced-motion: reduce) { .nbn-dot { transition: none; } .nbn-fill { width: 100%; animation: none !important; } }
</style>
