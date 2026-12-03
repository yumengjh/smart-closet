// 等待时间预估（server 设计 2026-12-03-等待时间预估 3.6）：取 /api/eta，会话内缓存 5 分钟，失败用内置默认。
// 镜头试穿启动耗时只报 kind、档位、结果与毫秒数，不带任何别的信息，失败静默。
import { shallowRef } from 'vue'
import { platformRequest } from './platform'
import type { StartOutcome } from '../tryon/startTiming'
import { etaKey, fallbackItem, parseEta, type EtaItem, type EtaKind, type EtaTier } from '../domain/eta'

const TTL_MS = 5 * 60 * 1000
const table = shallowRef<Map<string, EtaItem>>(new Map())
let loadedAt = 0, pending: Promise<void> | undefined

/** 后台取一次预估；缓存期内不重复请求，失败时保留已有结果或默认值。 */
export function loadEta(): Promise<void> {
  if (pending) return pending
  if (loadedAt && Date.now() - loadedAt < TTL_MS) return Promise.resolve()
  pending = platformRequest<unknown>('/api/eta')
    .then(data => { table.value = parseEta(data); loadedAt = Date.now() })
    .catch(() => { loadedAt = Date.now() - TTL_MS + 30_000 }) // 失败 30 秒后才再试，不影响页面
    .finally(() => { pending = undefined })
  return pending
}

/** 同步读取：有服务端结果用服务端的，否则用内置默认；读取时顺便触发后台刷新。响应式，更新后界面自动换。 */
export function estimateFor(kind: EtaKind, tier: EtaTier): EtaItem {
  void loadEta()
  return table.value.get(etaKey(kind, tier)) ?? fallbackItem(kind, tier)
}

/** 上报一次镜头试穿启动耗时。失败静默吞掉，绝不影响试穿。 */
export function reportRealtimeStart(tier: EtaTier, outcome: StartOutcome, durationMs: number): void {
  const ms = Math.min(600_000, Math.max(0, Math.round(durationMs)))
  if (!Number.isFinite(ms)) return
  try { void platformRequest<unknown>('/api/timings', 'POST', { kind: 'REALTIME_START', tier, outcome, durationMs: ms }).catch(() => {}) }
  catch { /* 静默 */ }
}
