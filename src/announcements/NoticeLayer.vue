<script setup lang="ts">
import { screenHeight } from '../domain/screen-height'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import './notice.css'
import { isTopLayer, popLayer, pushLayer } from './layerState'

/**
 * 公告浮层底座（详情与登录页详情共用）：Teleport 到 body，遮罩 + 居中卡片（center）或手机底部抽屉（sheet，可下拉关闭）。
 * Esc 与点遮罩只发出 dismiss，算不算“关闭”由使用方决定。打开时聚焦第一个按钮、Tab 在浮层内循环、锁住 body 滚动，关闭后焦点还给原来的元素。
 */
const props = defineProps<{ open: boolean; variant: 'center' | 'sheet'; labelledby: string; width?: string; maxHeight?: string }>()
const emit = defineEmits<{ dismiss: [] }>()

const token = Symbol('notice-layer')
const card = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null
let held = false

const duration = computed(() => props.variant === 'sheet' ? { enter: 320, leave: 260 } : { enter: 420, leave: 200 })
const cardVars = computed(() => ({ '--nl-w': props.width ?? 'min(360px, calc(100vw - 40px))', '--nl-h': screenHeight(props.maxHeight ?? (props.variant === 'sheet' ? '88dvh' : '82dvh')) }))

const focusables = () => Array.from(card.value?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') ?? []).filter(el => el.offsetParent !== null || el === document.activeElement)
function onEsc(e: KeyboardEvent) { if (e.key === 'Escape' && isTopLayer(token)) { e.preventDefault(); emit('dismiss') } }
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Tab' || !card.value) return
  const items = focusables()
  if (!items.length) { e.preventDefault(); card.value.focus(); return }
  const first = items[0], last = items[items.length - 1], active = document.activeElement
  if (e.shiftKey && (active === first || active === card.value)) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
}
async function acquire() {
  if (held) return
  held = true
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  pushLayer(token); window.addEventListener('keydown', onEsc)
  await nextTick()
  if (held) (focusables()[0] ?? card.value)?.focus({ preventScroll: true })
}
function release() {
  if (!held) return
  held = false
  popLayer(token); window.removeEventListener('keydown', onEsc)
  const back = returnFocus; returnFocus = null
  if (back && document.contains(back)) back.focus({ preventScroll: true })
}
watch(() => props.open, open => { if (open) void acquire(); else release() }, { immediate: true })
onBeforeUnmount(release)

// ---- sheet：按住顶部拖动条（或带 data-nl-drag 的头部）往下拖，超过 90px 或速度大于 0.5px/ms 就关闭，否则弹回。
const dragY = ref(0), dragging = ref(false), leaving = ref(false)
let startY = 0, startAt = 0, pointer = -1
const cardStyle = computed(() => leaving.value ? { transform: 'translateY(100%)' } : dragY.value > 0 ? { transform: `translateY(${dragY.value}px)` } : undefined)
function onDown(e: PointerEvent) {
  if (props.variant !== 'sheet' || leaving.value || !(e.target as HTMLElement).closest('.nl-grip, [data-nl-drag]')) return
  pointer = e.pointerId; startY = e.clientY; startAt = performance.now(); dragging.value = true
  card.value?.setPointerCapture(e.pointerId)
}
function onMove(e: PointerEvent) { if (dragging.value && e.pointerId === pointer) dragY.value = Math.max(0, e.clientY - startY) }
function onUp(e: PointerEvent) {
  if (!dragging.value || e.pointerId !== pointer) return
  dragging.value = false; pointer = -1
  const dy = Math.max(0, e.clientY - startY), speed = dy / Math.max(1, performance.now() - startAt)
  if (dy > 90 || (dy > 12 && speed > 0.5)) {
    leaving.value = true; dragY.value = 0; emit('dismiss')
    // 使用方没有真的关掉（不算关闭）就弹回来。
    setTimeout(() => { if (props.open) leaving.value = false }, 320)
  } else dragY.value = 0
}
watch(() => props.open, open => { if (!open) { dragY.value = 0; dragging.value = false } else leaving.value = false })
</script>
<template>
  <Teleport to="body">
    <Transition name="nl" :duration="duration">
      <div v-if="open" class="nl" :class="`nl-${variant}`">
        <div class="nl-mask" @click="emit('dismiss')" />
        <div ref="card" class="nl-card" :class="{ dragging }" :style="[cardVars, cardStyle]" role="dialog" aria-modal="true" :aria-labelledby="labelledby" tabindex="-1"
          @keydown="onKeydown" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp">
          <div v-if="variant === 'sheet'" class="nl-grip"><i /></div>
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
<style>
.nl { position: fixed; inset: 0; z-index: 1500; display: flex; justify-content: center; }
.nl-center { align-items: center; }
.nl-sheet { align-items: flex-end; }
.nl-mask { position: absolute; inset: 0; background: rgb(0 0 0 / .45); backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px); }
.nl-card { position: relative; display: flex; flex-direction: column; box-sizing: border-box; width: var(--nl-w); max-height: var(--nl-h); overflow: hidden; outline: none; background: var(--surface); color: var(--ink); box-shadow: 0 24px 60px -20px #00000066; }
.nl-center .nl-card { border-radius: 24px; }
.nl-sheet .nl-card { width: 100%; border-radius: 22px 22px 0 0; transition: transform 260ms var(--notice-sheet); }
.nl-sheet .nl-card.dragging { transition: none; }
.nl-grip { flex: none; display: flex; justify-content: center; padding: 10px 0 8px; touch-action: none; cursor: grab; }
.nl-grip i { width: 36px; height: 4px; border-radius: 2px; background: var(--line); }

.nl-enter-active .nl-mask { transition: opacity 220ms ease; }
.nl-leave-active .nl-mask { transition: opacity 200ms ease; }
.nl-enter-from .nl-mask, .nl-leave-to .nl-mask { opacity: 0; }
.nl-center.nl-enter-active .nl-card { transition: transform 420ms var(--notice-spring), opacity 240ms ease; }
.nl-center.nl-leave-active .nl-card { transition: transform 180ms ease-in, opacity 180ms ease-in; }
.nl-center.nl-enter-from .nl-card { transform: translateY(28px) scale(.94); opacity: 0; }
.nl-center.nl-leave-to .nl-card { transform: translateY(8px) scale(.96); opacity: 0; }
.nl-sheet.nl-enter-active .nl-card { transition: transform 320ms var(--notice-sheet); }
.nl-sheet.nl-leave-active .nl-card { transition: transform 260ms var(--notice-sheet); }
.nl-sheet.nl-enter-from .nl-card, .nl-sheet.nl-leave-to .nl-card { transform: translateY(100%); }

@media (prefers-reduced-motion: reduce) {
  .nl-enter-active .nl-mask, .nl-leave-active .nl-mask, .nl.nl-enter-active .nl-card, .nl.nl-leave-active .nl-card { transition: opacity 150ms linear !important; }
  .nl.nl-enter-from .nl-card, .nl.nl-leave-to .nl-card { transform: none !important; opacity: 0; }
}
</style>
