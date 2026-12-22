/**
 * 镜头里换衣服、换玩法的提示。
 * 实时服务只确认“收到了新条件”，不会说画面从哪一帧开始变，所以分两步说：正在换 → 已经换上、画面几秒内跟上（没变可以再换一次）。
 * 另外盯着变过的画面有没有新的一帧，停住了就直说，免得分不清是没换上还是卡住了。
 */
import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

export const SLOW_MS = 6000, SENT_MS = 8000, STALL_MS = 2500
export type Switching = { id: number; kind: 'sending' | 'sent'; name: string; at: number }
export type SwitchView = { tone: 'busy' | 'done' | 'stalled'; title: string; note: string; retry: boolean }

export function switchView(state: Switching | undefined, stalled: boolean, now: number): SwitchView | undefined {
  if (state?.kind === 'sending') return { tone: 'busy', title: `正在换成「${state.name}」`, note: stalled ? '画面停住了，正在等它恢复' : now - state.at >= SLOW_MS ? '网络有点慢，还在换' : '现在看到的还是上一个', retry: false }
  if (stalled) return { tone: 'stalled', title: '画面停住了', note: state ? `「${state.name}」已经发出，画面恢复后就会变` : '可能是网络不稳，正在等它恢复', retry: false }
  if (state && now - state.at < SENT_MS) return { tone: 'done', title: `已换「${state.name}」`, note: '画面几秒内跟上', retry: now - state.at >= 3000 }
}

/** 帧数在涨就是活的。浏览器不报帧数（一直是 0）时不下结论。 */
export class StallWatch {
  private frames = 0
  private movedAt = 0
  private seen = false
  reset() { this.frames = 0; this.movedAt = 0; this.seen = false }
  update(frames: number, now: number): boolean {
    if (frames !== this.frames) { this.seen = frames > 0; this.frames = frames; this.movedAt = now; return false }
    return this.seen && now - this.movedAt >= STALL_MS
  }
}

export function useSwitching(video: () => HTMLVideoElement | undefined, live: Ref<boolean>) {
  const state = ref<Switching>(), stalled = ref(false), now = ref(Date.now()), frames = new StallWatch()
  let serial = 0
  /** 返回这次的编号；后来又换了别的，前一次的结果就不再作数。 */
  function begin(name: string) { state.value = { id: ++serial, kind: 'sending', name, at: Date.now() }; now.value = Date.now(); return serial }
  function sent(id: number) { if (state.value?.id === id) { state.value = { ...state.value, kind: 'sent', at: Date.now() }; now.value = Date.now() } }
  function clear(id?: number) { if (id === undefined || state.value?.id === id) state.value = undefined }
  const timer = window.setInterval(() => {
    if (!live.value) return
    now.value = Date.now()
    stalled.value = frames.update(video()?.getVideoPlaybackQuality?.().totalVideoFrames ?? 0, now.value)
    if (state.value?.kind === 'sent' && now.value - state.value.at >= SENT_MS) state.value = undefined
  }, 500)
  watch(live, on => { frames.reset(); stalled.value = false; if (!on) state.value = undefined })
  onBeforeUnmount(() => clearInterval(timer))
  return { state, stalled, now, begin, sent, clear }
}
