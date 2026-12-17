import type { Directive } from 'vue'
import { useAnnouncementStore } from './store'
import type { Notice, NoticeSlot } from './slots'

/**
 * 曝光（设计 5.1）：公告元素至少一半在屏上、持续 1 秒才算一次；页面在后台时不算。
 * 用法：v-notice-impression="{ notice, slot: 'TODAY_BANNER' }"。同一会话同一位置同一公告只报一次由 tracker 去重。
 */
export type ImpressionValue = { notice: Notice; slot: NoticeSlot }
export const IMPRESSION_MS = 1000

type State = { value: ImpressionValue; observer?: IntersectionObserver; timer?: ReturnType<typeof setTimeout>; onScreen: boolean; onVisibility: () => void }
const states = new WeakMap<HTMLElement, State>()

function evaluate(state: State) {
  const counting = state.onScreen && document.visibilityState === 'visible'
  if (!counting) { clearTimeout(state.timer); state.timer = undefined; return }
  if (state.timer !== undefined) return
  state.timer = setTimeout(() => {
    state.timer = undefined
    if (state.onScreen && document.visibilityState === 'visible') useAnnouncementStore().impression(state.value.notice, state.value.slot)
  }, IMPRESSION_MS)
}

export const vNoticeImpression: Directive<HTMLElement, ImpressionValue> = {
  mounted(el, binding) {
    if (typeof IntersectionObserver === 'undefined') return
    const state: State = { value: binding.value, onScreen: false, onVisibility: () => evaluate(state) }
    state.observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1]
      state.onScreen = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.5)
      evaluate(state)
    }, { threshold: [0, 0.5, 1] })
    state.observer.observe(el)
    document.addEventListener('visibilitychange', state.onVisibility)
    states.set(el, state)
  },
  updated(el, binding) { const state = states.get(el); if (state) state.value = binding.value },
  unmounted(el) {
    const state = states.get(el)
    if (!state) return
    state.observer?.disconnect(); clearTimeout(state.timer)
    document.removeEventListener('visibilitychange', state.onVisibility)
    states.delete(el)
  },
}
