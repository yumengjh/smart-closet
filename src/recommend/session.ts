import { shallowRef } from 'vue'
import { accountIsStale, activeAccount, onAccountChange } from '../domain/accountSession.ts'
import type { RecommendedOutfit, RecommendationView } from './types'

/**
 * 推荐结果的页面缓存（推荐请求减量设计）加一层本机持久（今天页推荐本机缓存设计，smart-closet-server#312）。
 * 内存层：每模式最多 3 份；本机层只对 PERSIST 里的模式生效，一个账号一个 JSON，同一上海日期与本机日期内有效。
 * 本机读到的条目带着保存时的服务端推荐输入指纹（freshness），页面用 GET /api/recommendations/freshness 核对后才算数。
 */
const REUSE_MS = 5 * 60 * 1000
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })
/** 白名单：今天页卡组与条件、“我的搭配”预告首卡。InspirationBlock 与 RecommendationStrip 的键不含日期且带 Map，不加入。 */
const PERSIST = new Set(['today', 'today-selection', 'daily-preview'])
const STORE = 'yuda.reco.v1:'
export const MAX_STORED_BYTES = 512 * 1024
const SAVE_DELAY_MS = 300
const PER_MODE = 3

type Entry = { value: unknown; until: number; day: string; localDay: string; freshness: string | null; checkedAt: number; savedAt: number }
const modes = new Map<string, Map<string, Entry>>()
const pending = new Map<string, Promise<unknown>>()
const hydrated = new Set<string>()
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
let revision = 0
const previewRevision = shallowRef(0)

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
let storageOverride: StorageLike | null | undefined
/** 测试用：换成假的本机存储；传 null 表示没有本机存储，传 undefined 恢复默认。 */
export function useRecommendationStorage(next: StorageLike | null | undefined) { storageOverride = next }
function storage(): StorageLike | null {
  if (storageOverride !== undefined) return storageOverride
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}
function storedKeys(): string[] {
  const s = storage(); const keys: string[] = []
  if (!s) return keys
  try { for (let i = 0; i < s.length; i++) { const key = s.key(i); if (key?.startsWith(STORE)) keys.push(key) } } catch { /* storage blocked */ }
  return keys
}
function removeStored(key: string) { try { storage()?.removeItem(key) } catch { /* storage blocked */ } }
function clearStored(except?: string) { for (const key of storedKeys()) if (key !== STORE + except) removeStored(key) }

export function recommendationRevision() { return revision }

function resetMemory() {
  modes.clear(); pending.clear(); hydrated.clear()
  for (const timer of saveTimers.values()) clearTimeout(timer)
  saveTimers.clear()
  revision++
  previewRevision.value++
}

/** 测试用：模拟刷新页面——只丢内存，本机缓存留着。 */
export function dropRecommendationMemory() {
  for (const timer of saveTimers.values()) clearTimeout(timer)
  saveTimers.clear(); modes.clear(); pending.clear(); hydrated.clear()
}

/** 本机写操作之后作废：内存与所有账号的本机缓存一起清。 */
export function invalidateRecommendations() {
  resetMemory()
  clearStored()
}
// 刚进入登录状态（刷新页面、从没有账号变成有账号）不清本机缓存，只清别的账号留下的；换号、退出或页面失效整体清空。
let lastAccount = activeAccount()
onAccountChange(() => {
  const now = activeAccount()
  const entering = lastAccount === null && now !== null && !accountIsStale()
  lastAccount = now
  if (entering) { resetMemory(); clearStored(now!) } else invalidateRecommendations()
})

export function recommendationKey(input: object): string {
  return JSON.stringify(input, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value)
}

function modeKey(owner: string, mode: string) { return JSON.stringify([owner, mode]) }

/** 第一次用到某账号的白名单模式时，把本机缓存放回内存（标成“还没核对”）；跨天、格式不对的整份丢弃。 */
function hydrate(owner: string) {
  if (hydrated.has(owner)) return
  hydrated.add(owner)
  const s = storage(); if (!s) return
  const name = STORE + owner
  try {
    const raw = s.getItem(name); if (!raw) return
    const doc = JSON.parse(raw) as { v?: number; day?: string; localDay?: string; entries?: Record<string, Record<string, { value?: unknown; freshness?: unknown; savedAt?: unknown }>> }
    const now = new Date()
    if (!doc || doc.v !== 1 || doc.day !== DAY.format(now) || doc.localDay !== now.toDateString() || !doc.entries || typeof doc.entries !== 'object') { removeStored(name); return }
    for (const [mode, byKey] of Object.entries(doc.entries)) {
      if (!PERSIST.has(mode) || !byKey || typeof byKey !== 'object') continue
      const id = modeKey(owner, mode)
      const entries = modes.get(id) ?? new Map<string, Entry>()
      for (const [key, saved] of Object.entries(byKey).slice(-PER_MODE)) {
        if (!saved || typeof saved !== 'object' || !('value' in saved) || entries.has(key)) continue
        entries.set(key, { value: saved.value, until: Infinity, day: doc.day!, localDay: doc.localDay!, freshness: typeof saved.freshness === 'string' ? saved.freshness : null, checkedAt: 0, savedAt: Number(saved.savedAt) || 0 })
      }
      modes.set(id, entries)
    }
  } catch { removeStored(name) }
}

function writeOwner(owner: string) {
  const s = storage(); if (!s || accountIsStale()) return
  const now = new Date(); const day = DAY.format(now); const localDay = now.toDateString()
  const entries: Record<string, Record<string, { value: unknown; freshness: string | null; savedAt: number }>> = {}
  for (const mode of PERSIST) {
    const kept = [...(modes.get(modeKey(owner, mode)) ?? [])].filter(([, entry]) => entry.day === day && entry.localDay === localDay)
    if (kept.length) entries[mode] = Object.fromEntries(kept.map(([key, entry]) => [key, { value: entry.value, freshness: entry.freshness, savedAt: entry.savedAt }]))
  }
  const name = STORE + owner
  if (!Object.keys(entries).length) { removeStored(name); return }
  let text: string
  try { text = JSON.stringify({ v: 1, day, localDay, entries }) } catch { return }
  // 太大不写本机（只留内存），也不留下比内存旧的那一份。
  if (new TextEncoder().encode(text).length > MAX_STORED_BYTES) { removeStored(name); return }
  try { s.setItem(name, text) } catch { /* 配额满、隐私模式：只留内存 */ }
}
function writeNow(owner: string) {
  const timer = saveTimers.get(owner)
  if (timer) { clearTimeout(timer); saveTimers.delete(owner) }
  writeOwner(owner)
}

/** 卡组位置变化（划卡、撤销、续卡、换一件）后调用：300 ms 内合并成一次写入，不每帧写。 */
export function persistRecommendation(owner: string, mode: string, key: string) {
  if (!owner || !PERSIST.has(mode) || accountIsStale() || !modes.get(modeKey(owner, mode))?.has(key) || saveTimers.has(owner)) return
  saveTimers.set(owner, setTimeout(() => { saveTimers.delete(owner); writeOwner(owner) }, SAVE_DELAY_MS))
}
/** 页面隐藏或关闭前把还没写的写掉。 */
export function flushRecommendations() {
  for (const owner of [...saveTimers.keys()]) writeNow(owner)
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushRecommendations() })
  if (typeof addEventListener === 'function') addEventListener('pagehide', flushRecommendations)
}

export type RecommendationHit<T> = {
  value: T
  /** 条目保存时的服务端推荐输入指纹；旧响应没有时为 null。 */
  freshness: string | null
  /** 需要先和服务端核对：本机读来的，或白名单条目超过 5 分钟没核对过。 */
  needsCheck: boolean
}

export function getRecommendationHit<T>(owner: string, mode: string, key: string): RecommendationHit<T> | undefined {
  if (!owner || accountIsStale()) return
  const persistent = PERSIST.has(mode)
  if (persistent) hydrate(owner)
  const entries = modes.get(modeKey(owner, mode))
  const entry = entries?.get(key)
  if (!entries || !entry) return
  const now = new Date()
  entries.delete(key)
  if (entry.until <= now.getTime() || entry.day !== DAY.format(now) || entry.localDay !== now.toDateString()) return
  entries.set(key, entry)
  return { value: entry.value as T, freshness: entry.freshness, needsCheck: persistent && now.getTime() - entry.checkedAt > REUSE_MS }
}

export function getRecommendation<T>(owner: string, mode: string, key: string): T | undefined {
  return getRecommendationHit<T>(owner, mode, key)?.value
}

/** 服务端已确认这条仍然有效（指纹相同）：重新计 5 分钟。 */
export function markRecommendationChecked(owner: string, mode: string, key: string) {
  const entry = modes.get(modeKey(owner, mode))?.get(key)
  if (entry) entry.checkedAt = Date.now()
}

export function rememberRecommendation<T>(owner: string, mode: string, key: string, value: T, expected = revision, freshness?: string | null) {
  if (!owner || accountIsStale() || expected !== revision) return
  const persistent = PERSIST.has(mode)
  if (persistent) hydrate(owner)
  const id = modeKey(owner, mode)
  let entries = modes.get(id)
  if (!entries) { entries = new Map(); modes.set(id, entries) }
  const now = new Date()
  const previous = entries.get(key)
  const until = persistent ? Infinity : previous?.until ?? now.getTime() + REUSE_MS
  const stamp = freshness === undefined ? previous?.freshness ?? null : freshness
  entries.delete(key)
  entries.set(key, {
    value, until, day: DAY.format(now), localDay: now.toDateString(), freshness: stamp,
    // 同一份结果重新放回（划卡、记穿着后 keepDeck）沿用核对时间；换成新结果就是刚从服务端拿到的。
    checkedAt: previous && previous.freshness === stamp ? previous.checkedAt : now.getTime(), savedAt: now.getTime(),
  })
  if (entries.size > PER_MODE) entries.delete(entries.keys().next().value!)
  if (persistent) writeNow(owner)
}

export function forgetRecommendation(owner: string, mode: string, key: string) {
  if (owner && PERSIST.has(mode)) hydrate(owner)
  const entries = modes.get(modeKey(owner, mode))
  if (!entries?.delete(key)) return
  if (PERSIST.has(mode)) writeNow(owner)
}

export function fetchRecommendation<T>(owner: string, mode: string, key: string, load: () => Promise<T>): Promise<T> {
  const id = JSON.stringify([owner, mode, key])
  const existing = pending.get(id)
  if (existing) return existing as Promise<T>
  const request = load().finally(() => { if (pending.get(id) === request) pending.delete(id) })
  pending.set(id, request)
  return request
}

export function dailyPreview(owner: string): RecommendedOutfit | undefined {
  void previewRevision.value
  return getRecommendation(owner, 'daily-preview', '')
}
export function rememberDailyPreview(owner: string, outfit: RecommendedOutfit) {
  rememberRecommendation(owner, 'daily-preview', '', outfit)
  previewRevision.value++
}
export function handoffWelcomeRecommendation(owner: string, view: RecommendationView, expected: number) {
  rememberRecommendation(owner, 'welcome-handoff', '', view, expected)
}
export function takeWelcomeRecommendation(owner: string): RecommendationView | undefined {
  const view = getRecommendation<RecommendationView>(owner, 'welcome-handoff', '')
  forgetRecommendation(owner, 'welcome-handoff', '')
  return view
}
