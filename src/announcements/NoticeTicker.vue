<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import './notice.css'
import NoticeGlyph from './NoticeGlyph.vue'
import { vNoticeImpression } from './impression'
import { openLayers } from './layerState'
import { MARQUEE_GAP_PX, marqueeDuration, marqueeHoldRatio } from './slots'
import { useAnnouncementStore } from './store'

/**
 * 全站顶部滚动横幅（主界面顶栏下方）：一次显示一条，多条（最多 3）竖向翻页；标题放不下时横向跑马灯。
 * 悬停、聚焦、手指按住、页面在后台、横幅不在可视区、公告浮层打开时，跑马灯与自动翻页一起暂停。
 * 减少动态效果时：不滚动（省略号）、不自动翻页，“1/3”变成按钮手动切换。
 * 脱离文档流（用户 2026-12-17 要求）：Teleport 到 body、fixed 在屏幕上方居中，不推开页面；页面在顶部时停在顶栏下方，
 * 往下滚过顶栏后贴到屏幕顶端。
 */
const store = useAnnouncementStore()
const items = computed(() => store.visibleFor('TOP_BAR'))
const index = ref(0)
const notice = computed(() => items.value.length ? items.value[index.value % items.value.length] : null)
const pageKey = computed(() => notice.value ? `${notice.value.id}:${notice.value.contentVersion}` : '')
watch(() => items.value.length, length => { if (index.value >= length) index.value = 0 })

// ---- 暂停条件
const root = ref<HTMLElement | null>(null)
const hover = ref(false), focused = ref(false), touching = ref(false), pageHidden = ref(false), offscreen = ref(false)
const reduced = ref(false)
const paused = computed(() => hover.value || focused.value || touching.value || pageHidden.value || offscreen.value || openLayers.value > 0)
let motionQuery: MediaQueryList | undefined, io: IntersectionObserver | undefined, ro: ResizeObserver | undefined
const onMotion = () => { reduced.value = Boolean(motionQuery?.matches) }
const onVisibility = () => { pageHidden.value = document.visibilityState !== 'visible' }

// ---- 跑马灯：量一量标题宽度，放不下才滚
const viewport = ref<HTMLElement | null>(null)
let pageEl: HTMLElement | null = null
const textPx = ref(0), viewPx = ref(0)
const setPage = (el: unknown) => { if (el instanceof HTMLElement) pageEl = el }
function measure() {
  viewPx.value = viewport.value?.clientWidth ?? 0
  textPx.value = Math.ceil(pageEl?.querySelector('.nt-text')?.getBoundingClientRect().width ?? 0)
}
const scrolling = computed(() => !reduced.value && textPx.value > viewPx.value && viewPx.value > 0)
const loopMs = computed(() => marqueeDuration(textPx.value))
const trackStyle = computed(() => {
  if (!scrolling.value) return undefined
  const hold = Math.round(marqueeHoldRatio(textPx.value) * 1000) / 10
  return `--nt-dist: -${textPx.value + MARQUEE_GAP_PX}px; animation-duration: ${loopMs.value}ms; animation-timing-function: linear; animation-timing-function: linear(0 0%, 0 ${hold}%, 1 100%);`
})
watch(pageKey, async () => { await nextTick(); measure() })

// ---- 自动翻页：每条至少停 5s，在滚动就至少滚完一圈；暂停时不计时
const DWELL_MS = 5000, STEP_MS = 250
let elapsed = 0, timer: ReturnType<typeof setInterval> | undefined
function next() { if (items.value.length > 1) index.value = (index.value + 1) % items.value.length }
watch(pageKey, () => { elapsed = 0 })
function step() {
  if (reduced.value || paused.value || items.value.length < 2) return
  elapsed += STEP_MS
  if (elapsed >= Math.max(DWELL_MS, scrolling.value ? loopMs.value : 0)) next()
}

onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)'); onMotion(); motionQuery.addEventListener('change', onMotion)
  document.addEventListener('visibilitychange', onVisibility); onVisibility()
  timer = setInterval(step, STEP_MS)
})
// 横幅可能在挂载后才出现（v-if），元素变了就重新观察。
watch(root, el => {
  io?.disconnect(); offscreen.value = false
  if (el && typeof IntersectionObserver !== 'undefined') { io = new IntersectionObserver(entries => { offscreen.value = !entries[entries.length - 1]?.isIntersecting }); io.observe(el) }
})
watch(viewport, el => { ro?.disconnect(); if (el && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(measure); ro.observe(el) } })
onBeforeUnmount(() => {
  clearInterval(timer); io?.disconnect(); ro?.disconnect()
  motionQuery?.removeEventListener('change', onMotion); document.removeEventListener('visibilitychange', onVisibility)
})
const onPointerEnter = (e: PointerEvent) => { if (e.pointerType === 'mouse') hover.value = true }

// ---- 停靠：页面在顶部时停在顶栏下方，滚过顶栏后贴到屏幕顶端
const docked = ref(false)
const onScroll = () => { docked.value = window.scrollY > 40 }
onMounted(() => { onScroll(); window.addEventListener('scroll', onScroll, { passive: true }) })
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
</script>
<template>
  <Teleport to="body">
  <Transition name="nt-in">
  <div v-if="notice" ref="root" class="nt" :class="{ important: notice.level === 'IMPORTANT', docked }" :data-notice-level="notice.level" role="region" aria-label="公告"
    @pointerenter="onPointerEnter" @pointerleave="hover = false" @focusin="focused = true" @focusout="focused = false"
    @touchstart.passive="touching = true" @touchend="touching = false" @touchcancel="touching = false">
    <button type="button" class="nt-main" @click="store.openDetail(notice, 'TOP_BAR')">
      <NoticeGlyph class="nt-glyph" :level="notice.level" :size="16" />
      <span ref="viewport" class="nt-viewport" :class="{ scrolling }">
        <Transition name="nt-page">
          <span :key="pageKey" :ref="setPage" v-notice-impression="{ notice, slot: 'TOP_BAR' }" class="nt-page">
            <span class="nt-track" :class="{ run: scrolling, paused }" :style="trackStyle">
              <span class="nt-text">{{ notice.title }}</span>
              <template v-if="scrolling"><span class="nt-gap" aria-hidden="true" /><span class="nt-text" aria-hidden="true">{{ notice.title }}</span></template>
            </span>
          </span>
        </Transition>
      </span>
    </button>
    <button v-if="items.length > 1 && reduced" type="button" class="nt-count btn" @click="next">{{ index + 1 }}/{{ items.length }}</button>
    <span v-else-if="items.length > 1" class="nt-count">{{ index + 1 }}/{{ items.length }}</span>
    <button v-if="notice.closable" type="button" class="nt-close" aria-label="关闭这条公告" @click="store.dismiss(notice, 'TOP_BAR')"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
  </div>
  </Transition>
  </Teleport>
</template>
<style scoped>
.nt { --nt-top: 74px; position: fixed; z-index: 45; top: calc(env(safe-area-inset-top, 0px) + var(--nt-top)); left: 50%; display: flex; align-items: center; box-sizing: border-box; width: min(560px, calc(100vw - 24px)); height: 40px; border-radius: 20px;
  background: color-mix(in srgb, var(--surface) 86%, transparent); color: var(--ink); box-shadow: 0 0 0 1px var(--line), 0 10px 28px -14px #00000040; backdrop-filter: blur(14px) saturate(1.4); -webkit-backdrop-filter: blur(14px) saturate(1.4);
  transform: translateX(-50%); transition: top 260ms var(--notice-out); }
.nt.docked { --nt-top: 8px; }
.nt.important { background: color-mix(in srgb, var(--warning-bg) 92%, transparent); }
.nt-in-enter-active { transition: opacity 320ms var(--notice-out), transform 420ms var(--notice-spring); }
.nt-in-leave-active { transition: opacity 180ms ease-in, transform 180ms ease-in; }
.nt-in-enter-from, .nt-in-leave-to { opacity: 0; transform: translate(-50%, -14px) scale(.96); }
.nt.important .nt-glyph { color: var(--warning); }
.nt-glyph { margin-left: 14px; color: var(--muted-strong); }
.nt-main { position: relative; display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; height: 40px; padding: 0 8px 0 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.nt-main::before { content: ''; position: absolute; inset: -3px 0; }
.nt-main:focus-visible, .nt-close:focus-visible, .nt-count.btn:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; border-radius: 20px; }
.nt-viewport { position: relative; display: block; flex: 1; min-width: 0; height: 40px; overflow: hidden; }
.nt-viewport.scrolling { -webkit-mask-image: linear-gradient(90deg, transparent, #000 16px, #000 calc(100% - 16px), transparent); mask-image: linear-gradient(90deg, transparent, #000 16px, #000 calc(100% - 16px), transparent); }
.nt-page { position: absolute; inset: 0; display: flex; align-items: center; }
.nt-track { display: block; max-width: 100%; overflow: hidden; font-size: 13px; line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
.nt-track.run { display: flex; width: max-content; max-width: none; overflow: visible; animation: nt-run 10s infinite; will-change: transform; }
.nt-track.run.paused { animation-play-state: paused; }
.nt-gap { flex: none; width: 48px; }
.nt-count { flex: none; min-width: 28px; padding: 0 2px; border: 0; background: none; color: var(--muted); font-size: 11px; text-align: center; }
.nt-count.btn { height: 44px; min-width: 44px; margin: -3px 0; cursor: pointer; }
.nt-close { position: relative; flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: -3px 0; padding: 0; border: 0; background: none; color: var(--muted); cursor: pointer; }
@keyframes nt-run { from { transform: translateX(0); } to { transform: translateX(var(--nt-dist)); } }
.nt-page-enter-active, .nt-page-leave-active { transition: transform 320ms var(--notice-out), opacity 320ms var(--notice-out); }
.nt-page-enter-from { transform: translateY(70%); opacity: 0; }
.nt-page-leave-to { transform: translateY(-70%); opacity: 0; }
@media (max-width: 767px) { .nt { --nt-top: 62px; } .nt.docked { --nt-top: 8px; } }
@media (prefers-reduced-motion: reduce) {
  .nt { transition: none; }
  .nt-in-enter-active, .nt-in-leave-active { transition: opacity 150ms linear !important; }
  .nt-in-enter-from, .nt-in-leave-to { transform: translateX(-50%); }
  .nt-page-enter-active, .nt-page-leave-active { transition: opacity 150ms linear !important; }
  .nt-page-enter-from, .nt-page-leave-to { transform: none; }
}
</style>
