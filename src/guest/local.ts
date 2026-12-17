// 游客的本机数据（设计“本机数据与界面提示”）：三个键都只在浏览器里，服务端不保存。
// 存储不可用（隐私模式、被禁用、已满）时退化为只存在内存里，不报错。纯逻辑，不引入 vue，便于单测。
import type { GuestData, GuestOccasion, GuestPrefs, GuestSex, GuestVariant, GuestWant, TryResponse } from './types.ts'

export const GUEST_KEY = 'yuda.guest.v1'
export const PREFS_KEY = 'yuda.guest.prefs.v1'
export const CACHE_KEY = 'yuda.guest.cache.v1'
export const LOCAL_KEY = 'yuda.guest.local.v1'
export const MAX_PICKS = 30
export const MAX_WANTS = 20
export const MAX_CACHE = 20
export const MAX_STYLES = 3
const OCCASIONS: GuestOccasion[] = ['DAILY', 'COMMUTE', 'DATE', 'TRAVEL', 'SPORT']
const VARIANTS: GuestVariant[] = ['FEMALE', 'MALE', 'DEFAULT']

type KV = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
const memory = new Map<string, string>()
const memoryStore: KV = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => { memory.set(k, v) }, removeItem: k => { memory.delete(k) } }
let override: KV | null = null
/** 单测用：换掉底层存储（传 null 恢复）。 */
export function useStorage(store: KV | null) { override = store; memory.clear() }

export function read(key: string): string | null {
  try { const store = override ?? (typeof localStorage === 'undefined' ? memoryStore : localStorage); const value = store.getItem(key); return value ?? memory.get(key) ?? null }
  catch { return memory.get(key) ?? null }
}
export function write(key: string, value: string) {
  try { (override ?? (typeof localStorage === 'undefined' ? memoryStore : localStorage)).setItem(key, value); memory.delete(key) }
  catch { memory.set(key, value) }
}
export function drop(key: string) {
  memory.delete(key)
  try { (override ?? (typeof localStorage === 'undefined' ? memoryStore : localStorage)).removeItem(key) } catch { /* 存储不可用时内存里已清掉 */ }
}

export function newId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto
  if (c?.randomUUID) return c.randomUUID()
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`
}

const isOccasion = (value: unknown): value is GuestOccasion => typeof value === 'string' && (OCCASIONS as string[]).includes(value)
const isVariant = (value: unknown): value is GuestVariant => typeof value === 'string' && (VARIANTS as string[]).includes(value)
const strings = (value: unknown, max: number): string[] => Array.isArray(value) ? [...new Set(value.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80))].slice(0, max) : []

export const emptyGuest = (): GuestData => ({ v: 1, profile: { sex: null, styles: [] }, picks: [], wants: [], transferKey: null, updatedAt: 0 })

function cleanWant(raw: unknown): GuestWant | null {
  if (!raw || typeof raw !== 'object') return null
  const w = raw as Record<string, unknown>
  if (w.kind === 'TRY' && isOccasion(w.occasion)) {
    const presetIds = strings(w.presetIds, 8)
    return presetIds.length >= 2 ? { kind: 'TRY', occasion: w.occasion, presetIds } : null
  }
  if (w.kind === 'SHOWCASE' && typeof w.outfitId === 'string' && w.outfitId) return { kind: 'SHOWCASE', outfitId: w.outfitId.slice(0, 80) }
  return null
}

/** 读本机记录；数据损坏、版本不对时当作没有，并把坏数据清掉。 */
export function readGuest(): GuestData {
  const text = read(GUEST_KEY)
  if (!text) return emptyGuest()
  try {
    const raw = JSON.parse(text) as Record<string, unknown>
    if (!raw || typeof raw !== 'object' || raw.v !== 1) throw new Error('version')
    const profile = (raw.profile && typeof raw.profile === 'object' ? raw.profile : {}) as Record<string, unknown>
    const wants: GuestWant[] = []
    for (const item of Array.isArray(raw.wants) ? raw.wants : []) { const want = cleanWant(item); if (want && wants.length < MAX_WANTS) wants.push(want) }
    return {
      v: 1,
      profile: { sex: profile.sex === 'FEMALE' || profile.sex === 'MALE' ? profile.sex : null, styles: strings(profile.styles, MAX_STYLES) },
      picks: strings(raw.picks, MAX_PICKS), wants,
      transferKey: typeof raw.transferKey === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(raw.transferKey) ? raw.transferKey : null,
      updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
    }
  } catch { drop(GUEST_KEY); return emptyGuest() }
}

/** 写入时顺便补上幂等键（第一次写入生成，转移接口用）。 */
export function writeGuest(data: GuestData, now = Date.now()): GuestData {
  const next: GuestData = { ...data, transferKey: data.transferKey ?? newId(), updatedAt: now }
  write(GUEST_KEY, JSON.stringify(next))
  return next
}
export function clearGuest() { drop(GUEST_KEY) }

export const hasGuestData = (data: GuestData) => data.picks.length > 0 || data.wants.length > 0 || data.profile.sex !== null || data.profile.styles.length > 0

/** 转移弹窗里的数字：单品是挑过的与试搭里用到的合并去重；搭配只数试搭（示例衣柜里的搭配不转）。 */
export function guestCounts(data: GuestData) {
  const ids = new Set(data.picks)
  let outfits = 0
  for (const want of data.wants) if (want.kind === 'TRY') { outfits++; for (const id of want.presetIds) ids.add(id) }
  return { garments: ids.size, outfits, showcase: data.wants.length - outfits }
}

export function setPick(data: GuestData, id: string, on: boolean): { data: GuestData; full: boolean } {
  const has = data.picks.includes(id)
  if (!on) return { data: has ? { ...data, picks: data.picks.filter(x => x !== id) } : data, full: false }
  if (has) return { data, full: false }
  if (data.picks.length >= MAX_PICKS) return { data, full: true }
  return { data: { ...data, picks: [...data.picks, id] }, full: false }
}
export const sameWant = (a: GuestWant, b: GuestWant) =>
  a.kind === 'SHOWCASE' ? b.kind === 'SHOWCASE' && a.outfitId === b.outfitId
    : b.kind === 'TRY' && a.occasion === b.occasion && [...a.presetIds].sort().join(',') === [...b.presetIds].sort().join(',')
export function addWant(data: GuestData, want: GuestWant): { data: GuestData; status: 'added' | 'exists' | 'full' } {
  if (data.wants.some(x => sameWant(x, want))) return { data, status: 'exists' }
  if (data.wants.length >= MAX_WANTS) return { data, status: 'full' }
  return { data: { ...data, wants: [...data.wants, want] }, status: 'added' }
}
export const removeWant = (data: GuestData, want: GuestWant): GuestData => ({ ...data, wants: data.wants.filter(x => !sameWant(x, want)) })
export const withProfile = (data: GuestData, sex: GuestSex | null, styles: string[]): GuestData => ({ ...data, profile: { sex, styles: styles.slice(0, MAX_STYLES) } })

// 显示设置与访客 id：清除记录时不重置访客 id。
export function readPrefs(): GuestPrefs {
  let raw: Record<string, unknown> = {}
  try { const parsed = JSON.parse(read(PREFS_KEY) ?? '{}'); if (parsed && typeof parsed === 'object') raw = parsed } catch { /* 损坏时重新生成 */ }
  const visitorId = typeof raw.visitorId === 'string' && /^[0-9a-f-]{36}$/i.test(raw.visitorId) ? raw.visitorId : newId()
  const prefs: GuestPrefs = {
    visitorId, variant: isVariant(raw.variant) ? raw.variant : null, occasion: isOccasion(raw.occasion) ? raw.occasion : 'DAILY',
    rackView: raw.rackView === 'flat' ? 'flat' : 'hanger', tipShown: raw.tipShown === true,
  }
  if (raw.visitorId !== visitorId) write(PREFS_KEY, JSON.stringify(prefs))
  return prefs
}
export function updatePrefs(patch: Partial<GuestPrefs>): GuestPrefs {
  const next = { ...readPrefs(), ...patch, visitorId: readPrefs().visitorId }
  write(PREFS_KEY, JSON.stringify(next))
  return next
}

// 试搭结果的本机缓存：最多 20 条，最近用过的排最后。
export function tryCacheKey(snapshot: string, presetIds: string[], occasion: string, styles: string[], sex: string | null): string {
  return [snapshot, [...presetIds].sort().join(','), occasion, [...styles].sort().join(','), sex ?? ''].join('|')
}
type CacheEntry = { key: string; value: TryResponse }
function readCache(): CacheEntry[] {
  try { const list = JSON.parse(read(CACHE_KEY) ?? '[]'); return Array.isArray(list) ? list.filter((e): e is CacheEntry => e && typeof e.key === 'string' && e.value && Array.isArray(e.value.outfits)) : [] } catch { return [] }
}
export function cacheGet(key: string): TryResponse | null {
  const list = readCache(); const hit = list.find(e => e.key === key)
  if (!hit) return null
  write(CACHE_KEY, JSON.stringify([...list.filter(e => e !== hit), hit]))
  return hit.value
}
export function cachePut(key: string, value: TryResponse) {
  const list = readCache().filter(e => e.key !== key)
  write(CACHE_KEY, JSON.stringify([...list, { key, value }].slice(-MAX_CACHE)))
}
export const clearCache = () => drop(CACHE_KEY)
