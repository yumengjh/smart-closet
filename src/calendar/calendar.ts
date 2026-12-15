// 穿搭日历的纯逻辑（server 设计 2026-12-16-穿搭日历）：月网格、可选日期范围、每月小结、按月缓存。不依赖界面与网络，有单测（tests/calendar.test.ts）。

export type WearGarment = {
  id: string; status: 'ACTIVE' | 'WANTED' | 'TRASHED' | 'GONE' | string
  name?: string | null; displayUrl?: string | null; role?: string; category?: string[]; color?: string | null
}
export type WearSource = 'TODAY' | 'OUTFIT' | 'MANUAL' | 'AGENT'
export type WearLog = {
  id: string; wornOn: string; garments: WearGarment[]; outfit: { id: string; name: string } | null
  occasion: string | null; note: string | null; source: WearSource; createdAtMs: number; updatedAtMs: number
}
export type Cell = { date: string; inMonth: boolean }

export const MAX_PER_DAY = 5
export const NOTE_MAX = 100
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

/** 上海今天（YYYY-MM-DD），与服务端的业务日期一致。 */
export function todayShanghai(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  return parts
}
export const monthOf = (date: string) => date.slice(0, 7)
export function parseMonth(month: string): { year: number; month: number } | null {
  const hit = /^(\d{4})-(\d{2})$/.exec(month)
  if (!hit) return null
  const year = Number(hit[1]), m = Number(hit[2])
  return m >= 1 && m <= 12 ? { year, month: m } : null
}
export function daysInMonth(year: number, month: number): number { return new Date(Date.UTC(year, month, 0)).getUTCDate() }
export function shiftMonth(month: string, delta: number): string {
  const p = parseMonth(month)!
  const index = p.year * 12 + (p.month - 1) + delta
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`
}
export function monthRange(month: string): { from: string; to: string } {
  const p = parseMonth(month)!
  return { from: iso(p.year, p.month, 1), to: iso(p.year, p.month, daysInMonth(p.year, p.month)) }
}
/** 周一开头的整周网格（5 或 6 行）；月外的日子 inMonth 为 false。 */
export function monthGrid(month: string): Cell[][] {
  const p = parseMonth(month)!
  const lead = (new Date(Date.UTC(p.year, p.month - 1, 1)).getUTCDay() + 6) % 7
  const total = daysInMonth(p.year, p.month)
  const start = new Date(Date.UTC(p.year, p.month - 1, 1 - lead))
  const rows = Math.ceil((lead + total) / 7)
  const weeks: Cell[][] = []
  for (let r = 0; r < rows; r++) {
    const week: Cell[] = []
    for (let c = 0; c < 7; c++) {
      const d = new Date(start.getTime() + (r * 7 + c) * 86_400_000)
      const date = iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
      week.push({ date, inMonth: monthOf(date) === month })
    }
    weeks.push(week)
  }
  return weeks
}

/** 可补记的日期：今天往前一年内（含当天）。 */
export function dateWindow(today: string): { min: string; max: string } {
  const year = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), d = Number(today.slice(8, 10))
  const day = m === 2 && d === 29 ? 28 : d
  return { min: iso(year - 1, m, day), max: today }
}
export const isFuture = (date: string, today: string) => date > today
export function canBackfill(date: string, today: string): boolean {
  const { min, max } = dateWindow(today)
  return date >= min && date <= max
}
export const canGoNext = (month: string, today: string) => month < monthOf(today)

export function groupByDay(logs: WearLog[]): Map<string, WearLog[]> {
  const out = new Map<string, WearLog[]>()
  for (const log of [...logs].sort((a, b) => a.wornOn.localeCompare(b.wornOn) || a.createdAtMs - b.createdAtMs)) {
    const list = out.get(log.wornOn) ?? []
    list.push(log); out.set(log.wornOn, list)
  }
  return out
}

export type MonthSummary = { days: number; perDay: Record<string, number>; top: { garment: WearGarment; count: number }[]; counts: Record<string, number> }
/** 本月小结（纯计算）：记了几天、每天几套、穿得最多的 3 件（只算已拥有）、每件穿了几次。同一套里重复的衣物只算一次。 */
export function summarize(logs: WearLog[]): MonthSummary {
  const perDay: Record<string, number> = {}
  const counts: Record<string, number> = {}
  const info = new Map<string, WearGarment>()
  for (const log of logs) {
    perDay[log.wornOn] = (perDay[log.wornOn] ?? 0) + 1
    for (const g of new Map(log.garments.map(item => [item.id, item])).values()) {
      counts[g.id] = (counts[g.id] ?? 0) + 1
      if (g.status === 'ACTIVE' && !info.has(g.id)) info.set(g.id, g)
    }
  }
  const top = [...info.values()].map(garment => ({ garment, count: counts[garment.id]! }))
    .sort((a, b) => b.count - a.count || a.garment.id.localeCompare(b.garment.id)).slice(0, 3)
  return { days: Object.keys(perDay).length, perDay, top, counts }
}

export const SOURCE_LABELS: Record<WearSource, string> = { TODAY: '今天推荐', OUTFIT: '我的搭配', MANUAL: '自己挑的', AGENT: '助手记的' }
export function sourceLabel(log: Pick<WearLog, 'source' | 'outfit'>): string {
  if (log.source === 'OUTFIT') return log.outfit ? `我的搭配·${log.outfit.name}` : SOURCE_LABELS.OUTFIT
  return SOURCE_LABELS[log.source] ?? SOURCE_LABELS.MANUAL
}

export function swipeMonth(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0
  return dx < 0 ? 1 : -1
}

/** 按月缓存：切换月份不重复拉；写入后作废涉及的月份与相邻月（跨月边界的补记会影响相邻月的小结）。 */
export class MonthCache<T> {
  private store = new Map<string, T>()
  get(month: string): T | undefined { return this.store.get(month) }
  set(month: string, value: T) { this.store.set(month, value) }
  async load(month: string, fetcher: () => Promise<T>): Promise<T> {
    const hit = this.store.get(month)
    if (hit !== undefined) return hit
    const value = await fetcher()
    this.store.set(month, value)
    return value
  }
  invalidate(month: string) { for (const delta of [-1, 0, 1]) this.store.delete(shiftMonth(month, delta)) }
  clear() { this.store.clear() }
}
