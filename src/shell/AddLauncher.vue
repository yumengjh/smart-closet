<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MIcon from '../mirror/MIcon.vue'
import { playSound } from '../services/sound'
import { usePreferencesStore } from '../stores/preferences'
import { revealNavigate } from './revealNavigate'

/**
 * 手机底部中间的“＋”：点开只有两件事，拍一件和存穿搭图（用户 2026-12-22）。整理进度看“衣柜”上的小点和衣柜顶部，
 * 常见单品、种草从衣柜和拍一件里进。选一项后新页面从点中的那格展开（revealNavigate）。
 */
const router = useRouter(); const route = useRoute(); const preferences = usePreferencesStore()
const open = ref(false)
const mode = computed(() => preferences.navLabels)
const ACTIONS = [
  { key: 'garment', label: '拍一件', note: '衣服收进衣柜', icon: 'camera', to: '/add' },
  { key: 'inspiration', label: '存穿搭图', note: '喜欢的穿搭截图', icon: 'photo', to: '/inspirations?add=1' },
] as const
function toggle() { open.value = !open.value; playSound(open.value ? 'rise' : 'tick') }
function close() { if (open.value) { open.value = false; playSound('tick') } }
function choose(to: string, event: MouseEvent) {
  playSound('tap')
  const tile = (event.currentTarget as HTMLElement).getBoundingClientRect()
  void revealNavigate(router, to, { x: tile.left + tile.width / 2, y: tile.top + tile.height / 2, from: Math.min(tile.width, tile.height) / 2 }, () => { instant = true; open.value = false })
}
// Leaving is scripted so a reveal can drop the sheet at once: inside a View Transition no frame runs, and the new page
// must not be captured with the sheet still on it. The sheet stays in the old picture and grows away with it.
let instant = false
function sheetLeave(el: Element, done: () => void) {
  if (instant) { instant = false; void Promise.resolve().then(done); return }
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease', fill: 'forwards' }).finished.then(done, done)
}
function keys(event: KeyboardEvent) { if (event.key === 'Escape') close() }
watch(open, value => {
  document.documentElement.classList.toggle('add-menu-open', value)
  if (value) window.addEventListener('keydown', keys); else window.removeEventListener('keydown', keys)
})
watch(() => route.fullPath, () => { open.value = false })
onUnmounted(() => { window.removeEventListener('keydown', keys); document.documentElement.classList.remove('add-menu-open') })
</script>
<template>
  <a-button class="mobile-add" :class="{ open }" :aria-expanded="open" aria-haspopup="menu" :aria-label="open ? '收起添加菜单' : '添加'" @click="toggle">
    <em class="mobile-add-disc"><svg class="mobile-add-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></em>
    <b class="mobile-add-text">{{ open && mode === 'text' ? '收起' : '添加' }}</b>
  </a-button>
  <Teleport to="body">
    <Transition name="add-sheet" @leave="sheetLeave">
      <div v-if="open" class="add-sheet" @click.self="close">
        <div class="add-sheet-card" role="menu" aria-label="添加">
          <button v-for="(action, index) in ACTIONS" :key="action.key" type="button" class="add-sheet-tile" role="menuitem" :style="{ '--i': index }" @click="choose(action.to, $event)">
            <i class="add-sheet-icon"><MIcon :name="action.icon" :size="26" /></i><b>{{ action.label }}</b><small>{{ action.note }}</small>
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
<style>
/* Not scoped: the trigger sits in the .mobile-nav grid from style.css and the sheet lives under <body>.
   Inner parts are <em>/<b>/<i>, not <span>, so Ant Design rules for `.ant-btn > span` do not reach them (and the bar disc is not an <i>: `.mobile-nav i` is the pending dot). */
.mobile-nav .mobile-add.ant-btn { grid-column: 3; grid-row: 1; justify-self: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 64px; min-height: 50px; height: 50px; padding: 0; border: 0; border-radius: 0; color: var(--muted-subtle); background: transparent; box-shadow: none; font-size: 12px; }
/* html prefix: outranks Ant Design's runtime hover/focus fill, which otherwise leaves a light box after a tap. */
html .mobile-nav .mobile-add.ant-btn:hover, html .mobile-nav .mobile-add.ant-btn:focus, html .mobile-nav .mobile-add.ant-btn:active { color: var(--muted-subtle); background: transparent; }
html .mobile-nav .mobile-add.open.ant-btn { color: var(--ink); }
.mobile-add-disc { display: grid; place-items: center; width: 40px; height: 24px; border-radius: 12px; font-style: normal; color: var(--action-fg); background: var(--action-bg); transition: transform .28s cubic-bezier(.34, 1.56, .64, 1); }
.mobile-add.ant-btn:active .mobile-add-disc { transform: scale(.88); }
.mobile-add-mark { display: block; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; transition: transform .3s cubic-bezier(.34, 1.56, .64, 1); }
.mobile-add.open .mobile-add-mark { transform: rotate(135deg); }
.mobile-add.open .mobile-add-disc { animation: add-disc-jelly .5s cubic-bezier(.34, 1.56, .64, 1); }
@keyframes add-disc-jelly { 0% { transform: scale(1); } 30% { transform: scale(1.18, .82); } 60% { transform: scale(.92, 1.08); } 100% { transform: scale(1); } }
.mobile-add-text { font-weight: 400; line-height: 1.2; }
.mobile-add.open .mobile-add-text { font-weight: 600; }
html[data-nav-labels='icon'] .mobile-add-text { display: none; }
html[data-nav-labels='icon'] .mobile-add-disc { width: 44px; height: 28px; border-radius: 14px; }
html[data-nav-labels='text'] .mobile-add-disc { display: none; }
html[data-nav-labels='text'] .mobile-nav .mobile-add.ant-btn { width: auto; }
html[data-nav-labels='text'] .mobile-add-text { padding: 6px 16px; border-radius: 16px; font-size: 14px; font-weight: 500; color: var(--action-fg); background: var(--action-bg); }

/* While open the bar sits above the blur (the assistant orb is z 910), so the trigger stays usable as “close”. */
html.add-menu-open .mobile-nav { z-index: 930; }
.add-sheet { position: fixed; inset: 0; z-index: 920; background: color-mix(in srgb, var(--paper) 70%, transparent); backdrop-filter: blur(14px) saturate(1.1); -webkit-backdrop-filter: blur(14px) saturate(1.1); }
.add-sheet-card { position: absolute; left: 12px; right: 12px; bottom: calc(84px + env(safe-area-inset-bottom)); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 10px; border: 1px solid var(--line); border-radius: 22px; background: var(--surface); box-shadow: 0 18px 40px #0000002a, 0 2px 8px #00000012; transform-origin: 50% 100%; }
html[data-nav-labels='text'] .add-sheet-card { bottom: calc(70px + env(safe-area-inset-bottom)); }
.add-sheet-tile { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; padding: 16px; font: inherit; text-align: left; color: var(--ink); background: var(--surface-alt); border: 0; border-radius: 16px; cursor: pointer; transition: transform .15s ease; }
.add-sheet-tile:active { transform: scale(.96); }
.add-sheet-tile:focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 2px; }
.add-sheet-icon { display: grid; place-items: center; width: 48px; height: 48px; margin-bottom: 14px; border-radius: 14px; color: var(--ink); background: var(--surface); }
.add-sheet-tile:first-child .add-sheet-icon { background: var(--action-bg); color: var(--action-fg); }
.add-sheet-tile b { font-size: 17px; font-weight: 600; line-height: 1.4; } .add-sheet-tile small { font-size: 13px; line-height: 1.4; color: var(--muted-strong); }

/* Card rises from the bar; tiles follow one after another. */
.add-sheet-enter-active { transition: opacity .2s ease; }
.add-sheet-enter-from { opacity: 0; }
.add-sheet-enter-active .add-sheet-card { transition: transform .34s cubic-bezier(.22, 1.2, .36, 1); }
.add-sheet-enter-from .add-sheet-card { transform: translateY(24px) scale(.94); }
.add-sheet-enter-active .add-sheet-tile { transition: opacity .24s ease calc(60ms + var(--i) * 35ms), transform .32s cubic-bezier(.22, 1.3, .36, 1) calc(60ms + var(--i) * 35ms); }
.add-sheet-enter-from .add-sheet-tile { opacity: 0; transform: translateY(14px) scale(.9); }
.add-sheet-enter-active .add-sheet-icon { animation: add-icon-pop .5s cubic-bezier(.34, 1.56, .64, 1) calc(120ms + var(--i) * 45ms) backwards; }
@keyframes add-icon-pop { 0% { transform: scale(.4) rotate(-20deg); } 70% { transform: scale(1.12) rotate(4deg); } 100% { transform: none; } }

@media (prefers-reduced-motion: reduce) {
  .mobile-add.open .mobile-add-disc, .add-sheet-enter-active .add-sheet-icon { animation: none; }
  .mobile-add-disc, .mobile-add-mark, .add-sheet-tile, .add-sheet-enter-active .add-sheet-card, .add-sheet-enter-active .add-sheet-tile { transition: none; }
  .add-sheet-enter-from .add-sheet-card, .add-sheet-enter-from .add-sheet-tile { transform: none; }
}
</style>
