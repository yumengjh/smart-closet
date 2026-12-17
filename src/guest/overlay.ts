// 游客在示例衣柜上做的本机改动（键 yuda.guest.local.v1，按分套分开）：存搭配、想穿、衣物标签与标记、今天穿了、衣柜偏好。
// 读的时候叠加在快照之上；不转到账号（转到账号的只有 yuda.guest.v1 里试搭挑的常见单品、搭配和风格偏好）。
// 纯逻辑，不引入 vue；存储不可用时退化为内存（沿用 local.ts）。
import { drop, LOCAL_KEY, read, write } from './local.ts'
import { GuestLimitError } from './error.ts'
import type { GuestVariant, WireOutfit } from './types.ts'

export const MAX_LOCAL_OUTFITS = 20
export const MAX_LOCAL_ITEMS = 200

export type LocalMark = { tags: string[]; note: string | null; purchasePriceMinor: number | null; purchaseCurrency: string | null; purchaseDate: string | null; holdStatus: string; holdUntil: string | null; updatedAt: number }
export type LocalWear = { id: string; wornOn: string; garmentIds: string[]; outfitId: string | null; note: string | null; occasion: string | null; source: string; createdAtMs: number; updatedAtMs: number }
export type LocalVariant = {
  /** 本机新建或改过的搭配（完整对象）；改过的快照搭配用同一个 id 盖住原来的。 */
  outfits: WireOutfit[]
  removed: string[]
  favorites: Record<string, boolean>
  marks: Record<string, LocalMark>
  wears: LocalWear[]
  prefs: Record<string, unknown>
}
type LocalFile = { v: 1; variants: Partial<Record<GuestVariant, LocalVariant>> }

export const emptyVariant = (): LocalVariant => ({ outfits: [], removed: [], favorites: {}, marks: {}, wears: [], prefs: {} })
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function cleanVariant(raw: unknown): LocalVariant {
  const out = emptyVariant()
  if (!isObject(raw)) return out
  if (Array.isArray(raw.outfits)) out.outfits = raw.outfits.filter((o): o is WireOutfit => isObject(o) && typeof o.id === 'string' && isObject(o.scene)).slice(0, MAX_LOCAL_OUTFITS)
  if (Array.isArray(raw.removed)) out.removed = raw.removed.filter((x): x is string => typeof x === 'string').slice(0, MAX_LOCAL_ITEMS)
  if (isObject(raw.favorites)) for (const [id, on] of Object.entries(raw.favorites).slice(0, MAX_LOCAL_ITEMS)) if (typeof on === 'boolean') out.favorites[id] = on
  if (isObject(raw.marks)) for (const [id, mark] of Object.entries(raw.marks).slice(0, MAX_LOCAL_ITEMS)) if (isObject(mark)) out.marks[id] = mark as unknown as LocalMark
  if (Array.isArray(raw.wears)) out.wears = raw.wears.filter((w): w is LocalWear => isObject(w) && typeof w.id === 'string' && typeof w.wornOn === 'string' && Array.isArray(w.garmentIds)).slice(0, MAX_LOCAL_ITEMS)
  if (isObject(raw.prefs)) out.prefs = { ...raw.prefs }
  return out
}

function readFile(): LocalFile {
  const text = read(LOCAL_KEY)
  if (!text) return { v: 1, variants: {} }
  try {
    const raw = JSON.parse(text) as Record<string, unknown>
    if (!isObject(raw) || raw.v !== 1 || !isObject(raw.variants)) throw new Error('version')
    const variants: LocalFile['variants'] = {}
    for (const [name, value] of Object.entries(raw.variants)) if (name === 'FEMALE' || name === 'MALE' || name === 'DEFAULT') variants[name] = cleanVariant(value)
    return { v: 1, variants }
  } catch { drop(LOCAL_KEY); return { v: 1, variants: {} } }
}

export function readLocal(variant: GuestVariant): LocalVariant { return readFile().variants[variant] ?? emptyVariant() }
export function writeLocal(variant: GuestVariant, data: LocalVariant) {
  const file = readFile()
  file.variants[variant] = data
  write(LOCAL_KEY, JSON.stringify(file))
}
/** 读-改-写；改的函数里抛 GuestLimitError 时什么都不写。 */
export function updateLocal<T>(variant: GuestVariant, change: (data: LocalVariant) => T): T {
  const data = readLocal(variant)
  const result = change(data)
  writeLocal(variant, data)
  return result
}
export const clearLocal = () => drop(LOCAL_KEY)

export function countLocal(): number {
  let total = 0
  for (const data of Object.values(readFile().variants)) total += data.outfits.length + Object.keys(data.marks).length + data.wears.length + Object.values(data.favorites).filter(Boolean).length
  return total
}

// 上限：搭配最多 20 套，其余每类最多 200 条；超出时抛 GuestLimitError（message 是要给用户看的那句话）。
export function putOutfit(data: LocalVariant, outfit: WireOutfit) {
  const index = data.outfits.findIndex(o => o.id === outfit.id)
  if (index >= 0) { data.outfits[index] = outfit; return }
  if (data.outfits.length >= MAX_LOCAL_OUTFITS) throw new GuestLimitError(MAX_LOCAL_OUTFITS)
  data.outfits.unshift(outfit)
}
export function putMark(data: LocalVariant, id: string, mark: LocalMark) {
  if (!(id in data.marks) && Object.keys(data.marks).length >= MAX_LOCAL_ITEMS) throw new GuestLimitError(MAX_LOCAL_ITEMS)
  data.marks[id] = mark
}
export function putFavorite(data: LocalVariant, id: string, on: boolean) {
  if (on && !data.favorites[id] && Object.values(data.favorites).filter(Boolean).length >= MAX_LOCAL_ITEMS) throw new GuestLimitError(MAX_LOCAL_ITEMS)
  data.favorites[id] = on
}
export function putWear(data: LocalVariant, wear: LocalWear) {
  const index = data.wears.findIndex(w => w.id === wear.id)
  if (index >= 0) { data.wears[index] = wear; return }
  if (data.wears.length >= MAX_LOCAL_ITEMS) throw new GuestLimitError(MAX_LOCAL_ITEMS)
  data.wears.unshift(wear)
}
