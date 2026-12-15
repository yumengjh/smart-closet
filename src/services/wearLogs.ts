// 穿搭日历的接口（server 设计 2026-12-16-穿搭日历，#314）。写入后作废涉及月份的缓存；
// services/api.ts 对 /api/wear-logs 的写入本来就会作废今天页的推荐缓存（PATCH、DELETE 同样命中）。
import { request } from './api'
import { MonthCache, monthOf, monthRange, type WearLog, type WearSource } from '../calendar/calendar'

export type WearInput = { garmentIds?: string[]; outfitId?: string | null; wornOn?: string; note?: string | null; occasion?: string | null; source?: Exclude<WearSource, 'AGENT'> }

const cache = new MonthCache<WearLog[]>()

export const wearLogApi = {
  range(from: string, to: string) { return request<WearLog[]>(`/api/wear-logs?from=${from}&to=${to}`) },
  /** 一个自然月的记录；同一个月不重复拉。 */
  month(month: string, options: { fresh?: boolean } = {}) {
    if (options.fresh) cache.invalidate(month)
    const { from, to } = monthRange(month)
    return cache.load(month, () => wearLogApi.range(from, to))
  },
  async create(input: WearInput) {
    const result = await request<{ id: string; wornOn: string; garmentIds: string[] }>('/api/wear-logs', { method: 'POST', body: JSON.stringify(input) })
    cache.invalidate(monthOf(result.wornOn)); return result
  },
  async update(id: string, patch: WearInput, previousDay: string) {
    const result = await request<WearLog>(`/api/wear-logs/${id}`, { method: 'PATCH', body: JSON.stringify(patch) })
    cache.invalidate(monthOf(previousDay)); cache.invalidate(monthOf(result.wornOn)); return result
  },
  async remove(id: string, day: string) {
    await request<void>(`/api/wear-logs/${id}`, { method: 'DELETE' })
    cache.invalidate(monthOf(day))
  },
  forget() { cache.clear() },
}
