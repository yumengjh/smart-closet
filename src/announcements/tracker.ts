// 公告上报：会话内去重、攒批发送（2 秒或 20 条）、页面隐藏时补发。只走 /api/announcements/events，不经 analytics.ts。
// 纯逻辑：发送、计时、平台都由外面注入，便于单测；真实接线在 runtime.ts。
import type { NoticeEvent, NoticePlatform } from './slots'

export const FLUSH_MS = 2000
export const MAX_BATCH = 20

export type TrackerOptions = {
  send: (platform: NoticePlatform, events: NoticeEvent[], keepalive: boolean) => Promise<unknown>
  platform: () => NoticePlatform
  /** 管理员页面（/admin*）、演示模式等返回 false，不记也不发。 */
  enabled?: () => boolean
  /** 未登录只能报登录页位置。 */
  signedIn?: () => boolean
  schedule?: (run: () => void, ms: number) => unknown
  cancel?: (handle: unknown) => void
  flushMs?: number
  maxBatch?: number
}

/**
 * 去重规则（5.1）：曝光——同一会话、同一位置、同一公告一次；阅读——同一会话一条公告一次；
 * 关闭——同一会话同一位置一次；点击每次都报。
 */
export function dedupeKey(e: NoticeEvent): string | null {
  switch (e.type) {
    case 'IMPRESSION': case 'DISMISS': return `${e.type}|${e.id}|${e.contentVersion}|${e.slot}`
    case 'READ': return `READ|${e.id}|${e.contentVersion}`
    default: return null
  }
}

export function createTracker(options: TrackerOptions) {
  const schedule = options.schedule ?? ((run: () => void, ms: number) => setTimeout(run, ms))
  const cancel = options.cancel ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>))
  const flushMs = options.flushMs ?? FLUSH_MS, maxBatch = options.maxBatch ?? MAX_BATCH
  const seen = new Set<string>()
  let queue: NoticeEvent[] = []
  let timer: unknown = null

  function arm() { if (timer === null) timer = schedule(() => { timer = null; void flush() }, flushMs) }
  function disarm() { if (timer !== null) { cancel(timer); timer = null } }

  /** 记一个事件；返回是否真的入队（被去重或不该报的返回 false）。 */
  function track(event: NoticeEvent): boolean {
    if (options.enabled && !options.enabled()) return false
    if (options.signedIn && !options.signedIn() && event.slot !== 'LOGIN') return false
    const key = dedupeKey(event)
    if (key !== null) { if (seen.has(key)) return false; seen.add(key) }
    queue.push({ id: event.id, contentVersion: event.contentVersion, slot: event.slot, type: event.type })
    if (queue.length >= maxBatch) void flush(); else arm()
    return true
  }

  /** 发出队列里的全部事件，每次最多 maxBatch 条；失败的丢弃，不重试（统计丢几条不影响功能）。 */
  async function flush(keepalive = false): Promise<void> {
    disarm()
    while (queue.length) {
      const batch = queue.splice(0, maxBatch)
      try { await options.send(options.platform(), batch, keepalive) } catch { /* 统计不能影响任何功能 */ }
    }
  }
  /** 换账号或退出时：丢掉没发的，会话内去重也重新开始。 */
  function reset() { disarm(); queue = []; seen.clear() }
  return { track, flush, reset, pending: () => queue.length }
}
export type Tracker = ReturnType<typeof createTracker>
