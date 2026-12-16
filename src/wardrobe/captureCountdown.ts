import { ref } from 'vue'

export type CountdownSeconds = 0 | 3 | 10
export const COUNTDOWN_KEY = 'yuda.capture.countdown'
export const COUNTDOWN_STEPS: readonly CountdownSeconds[] = [0, 3, 10]

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
function defaultStorage(): StorageLike | undefined { try { return globalThis.localStorage } catch { return undefined } }

/** 读本机保存的倒计时档位；没有、不认识或存储不可用都按关。 */
export function readCountdown(storage: StorageLike | undefined = defaultStorage()): CountdownSeconds {
  try {
    const value = Number(storage?.getItem(COUNTDOWN_KEY))
    return value === 3 || value === 10 ? value : 0
  } catch { return 0 }
}
export function writeCountdown(value: CountdownSeconds, storage: StorageLike | undefined = defaultStorage()) {
  try { storage?.setItem(COUNTDOWN_KEY, String(value)) } catch { /* 存储不可用时本次仍生效。 */ }
}
/** 关 → 3 → 10 → 关。 */
export function nextCountdown(value: CountdownSeconds): CountdownSeconds {
  return COUNTDOWN_STEPS[(COUNTDOWN_STEPS.indexOf(value) + 1) % COUNTDOWN_STEPS.length]
}

/** 录入设置和页面内相机共用的档位，改动立即写回本机。 */
export const captureCountdown = ref<CountdownSeconds>(readCountdown())
export function setCaptureCountdown(value: CountdownSeconds) { captureCountdown.value = value; writeCountdown(value) }

export interface CountdownTimers { setInterval: (fn: () => void, ms: number) => unknown; clearInterval: (id: any) => void }
/** 倒计时推进器：计时器可注入。seconds 为 0 时立即触发；每过一秒回报剩余秒数，数到 0 触发 onFire。 */
export function createCountdownRunner(timers: CountdownTimers = { setInterval: (fn, ms) => globalThis.setInterval(fn, ms), clearInterval: id => globalThis.clearInterval(id) }) {
  let id: unknown
  let active = false
  function cancel() { if (id !== undefined) timers.clearInterval(id); id = undefined; active = false }
  function start(seconds: number, onTick: (remaining: number) => void, onFire: () => void) {
    cancel()
    if (!(seconds > 0)) { onFire(); return }
    let remaining = Math.floor(seconds)
    active = true
    onTick(remaining)
    id = timers.setInterval(() => {
      remaining--
      if (remaining > 0) { onTick(remaining); return }
      cancel(); onFire()
    }, 1000)
  }
  return { start, cancel, get active() { return active } }
}
