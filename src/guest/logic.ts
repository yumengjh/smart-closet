// 游客页面的纯逻辑：今天的起始位置与轮换、快照 → 展示数据、预设性别口径、试搭请求校验。不碰网络与浏览器对象。
import type { GuestOccasion, GuestSex, SnapshotGarment, SnapshotPreset, SnapshotToday, SnapshotVariant, TryRequest } from './types.ts'

export const MIN_PICKS = 5
export const MAX_TRY = 30

/** 一年中的第几天（1 起），按本地日期算。 */
export function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0)
  return Math.floor((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - start.getTime()) / 86400000)
}
/** 今天从第几套开始：一年中的第几天对套数取余。 */
export const startIndex = (date: Date, count: number) => count > 0 ? dayOfYear(date) % count : 0
/** 从起始位置开始轮一圈；“换一套”只在本机往下翻，不发请求。 */
export function rotate<T>(items: T[], start: number): T[] {
  if (!items.length) return []
  const at = ((start % items.length) + items.length) % items.length
  return [...items.slice(at), ...items.slice(0, at)]
}

export type GuestPiece = { id: string; name: string; role: string; color: string; categories: string[]; reasons: string[]; displayUrl: string }
export type GuestCard = { key: string; logId: null; rank: number; name: string; score: number; highlights: string[]; warnings: string[]; tags: string[]; garments: GuestPiece[]; dimensions: never[]; outers: never[]; template: null }

/** 快照里的衣物 → 拼图用的件（大图用中图）。 */
export const pieceOf = (g: SnapshotGarment): GuestPiece => ({ id: g.id, name: g.name, role: g.role, color: g.color, categories: [g.category], reasons: [], displayUrl: g.imageUrl })

/** 今天的一套 → 封面卡片需要的形状；找不到衣物的件跳过，一件都没有就不出这张卡。 */
export function todayCard(item: SnapshotToday, variant: SnapshotVariant, title: string, rank: number): GuestCard | null {
  const byId = new Map(variant.garments.map(g => [g.id, g]))
  const garments = item.garmentIds.map(id => byId.get(id)).filter((g): g is SnapshotGarment => Boolean(g)).map(pieceOf)
  if (!garments.length) return null
  return { key: item.id, logId: null, rank, name: title, score: 0, highlights: item.highlights, warnings: [], tags: [], garments, dimensions: [], outers: [], template: null }
}
export function todayCards(variant: SnapshotVariant | null, occasion: GuestOccasion, title: string, date: Date): GuestCard[] {
  const list = variant?.today[occasion] ?? []
  const cards = list.map((item, i) => todayCard(item, variant!, title, i + 1)).filter((c): c is GuestCard => c !== null)
  return rotate(cards, startIndex(date, cards.length))
}

/** 快照预设的 gender 取值 FEMALE / MALE / null，统一成预设库口径（女款 / 男款），好直接用 rankPresets。 */
export function presetGender(value: string | null | undefined): '女款' | '男款' | null {
  return value === 'FEMALE' || value === '女款' ? '女款' : value === 'MALE' || value === '男款' ? '男款' : null
}
export type GuestPreset = SnapshotPreset & { displayUrl: string; gender: string | null }
export const presetView = (p: SnapshotPreset): GuestPreset => ({ ...p, gender: presetGender(p.gender), displayUrl: p.thumbUrl })

/** 衣柜衣架视图的隔间（与 wardrobe/rack.ts 的叫法一致）。 */
const BAY_OF: Record<string, string> = { OUTER: '外套', TOP: '上装', INNER: '上装', ONE_PIECE: '连衣裙与连体', OVERALL: '连衣裙与连体', BOTTOM: '下装', SHOES: '鞋' }
const BAY_ORDER = ['外套', '上装', '连衣裙与连体', '下装', '鞋', '包与配饰']
export function guestBays(garments: SnapshotGarment[]): { label: string; items: SnapshotGarment[] }[] {
  const map = new Map<string, SnapshotGarment[]>()
  for (const g of garments) { const label = BAY_OF[g.role] ?? '包与配饰'; map.set(label, [...(map.get(label) ?? []), g]) }
  return BAY_ORDER.filter(label => map.has(label)).map(label => ({ label, items: map.get(label)! }))
}

export type TryProblem = 'FEW' | 'MANY' | null
export const tryProblem = (count: number): TryProblem => count < MIN_PICKS ? 'FEW' : count > MAX_TRY ? 'MANY' : null
export function tryRequest(snapshot: string, presetIds: string[], occasion: GuestOccasion, styles: string[], sex: GuestSex | null): TryRequest {
  return { snapshot, presetIds: [...presetIds], occasion, styles: styles.slice(0, 3), sex }
}

const ROLE_OF_GROUP: Record<string, string> = { 上装: 'TOP', 外套: 'OUTER', 下装: 'BOTTOM', 连体: 'ONE_PIECE', 鞋: 'SHOES' }
/** 预设的拼图位置：按衣柜位置分组对应到推荐里的部位；配饰与其他放在角落。 */
export const roleOfGroup = (group: string) => ROLE_OF_GROUP[group] ?? 'ACCESSORY'
