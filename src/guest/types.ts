// 游客体验（鱼搭 #322）的接口类型，字段与形状以 server 计划第三节为准。
export type GuestVariant = 'FEMALE' | 'MALE' | 'DEFAULT'
export type GuestOccasion = 'DAILY' | 'COMMUTE' | 'DATE' | 'TRAVEL' | 'SPORT'
export type GuestSex = 'FEMALE' | 'MALE'
export type GuestReason = 'WANT' | 'ADD' | 'ASSISTANT' | 'SEARCH' | 'RENDER' | 'LIVE' | 'SAVE' | 'SWAP' | 'EXPLAIN' | 'TASTE' | 'ME'
export type GuestEntries = { try: boolean; renders: boolean; models: boolean; creations: boolean }

/** GET /api/app/guest：关闭或还没有生效快照时只有 enabled=false。 */
export type GuestStatus = { enabled: boolean; snapshot?: string; variants?: GuestVariant[]; entries?: GuestEntries }

/** 快照第二版（schema 2）：每个数据集都是正式接口对展柜账号返回内容的净化副本，形状与正式响应一致。 */
export type WireGarment = { id: string; status: string; name?: string | null; favorite?: boolean; revision: number; createdAtMs: number; updatedAtMs: number; displayUrl: string; effective: Record<string, string[]>; overrides?: Record<string, string[]> } & Record<string, unknown>
export type WireOutfit = { id: string; name: string; revision: number; createdAtMs: number; updatedAtMs: number; scene: { version: number; elements: Record<string, unknown>[] }; favorite?: boolean; collectionIds?: string[]; inspirationId?: string | null }
/** 推荐响应（RecommendationView）里这里只用到的字段；其余原样交给页面。 */
export type WireRecommendation = { runId: string; outfits: Record<string, unknown>[]; hasMore: boolean; freshness?: string | null } & Record<string, unknown>
export type SnapshotToday = { first: WireRecommendation; more: WireRecommendation[] }
export type SnapshotPreset = { id: string; name: string | null; fields: Record<string, string[]>; gender: string | null; styles: string[]; seasons: string[]; thumbUrl: string }
export type SnapshotVariant = {
  garments: WireGarment[]; outfits: WireOutfit[]; today: Partial<Record<GuestOccasion, SnapshotToday>>
  /** 键是正式 GET 路径（带查询串时写成前端实际发出的样子），值是该路径对展柜账号的响应体。 */
  responses: Record<string, unknown>
}
export type GuestSnapshot = { schema: 2; version: string; publishedAtMs: number; season: string; presets: SnapshotPreset[]; variants: Partial<Record<GuestVariant, SnapshotVariant>> }

export type TryRequest = { snapshot: string; presetIds: string[]; occasion: GuestOccasion; styles: string[]; sex: GuestSex | null }
export type TryOutfit = { items: { presetId: string; role: string }[]; highlights: string[] }
export type TryResponse = { outfits: TryOutfit[]; cached: boolean }

export type TransferRequest = { visitorId: string | null; presetIds: string[]; profile: { sex: GuestSex | null; styles: string[] }; outfits: { occasion: GuestOccasion; presetIds: string[] }[] }
export type TransferResponse = { garments: { imported: number; skipped: number }; profile: { sexSet: boolean; stylesSet: boolean }; outfits: { saved: number; skipped: number } }

/** 本机键 yuda.guest.v1。 */
export type GuestWant = { kind: 'TRY'; occasion: GuestOccasion; presetIds: string[] } | { kind: 'SHOWCASE'; outfitId: string }
export type GuestData = { v: 1; profile: { sex: GuestSex | null; styles: string[] }; picks: string[]; wants: GuestWant[]; transferKey: string | null; updatedAt: number }
/** 本机键 yuda.guest.prefs.v1。 */
export type GuestPrefs = { visitorId: string; variant: GuestVariant | null; occasion: GuestOccasion; rackView: 'hanger' | 'flat'; tipShown: boolean }

export const GUEST_OCCASIONS: { value: GuestOccasion; label: string }[] = [
  { value: 'DAILY', label: '日常' }, { value: 'COMMUTE', label: '上班' }, { value: 'DATE', label: '约会' }, { value: 'TRAVEL', label: '度假' }, { value: 'SPORT', label: '运动' },
]
export const VARIANT_LABEL: Record<GuestVariant, string> = { FEMALE: '女生', MALE: '男生', DEFAULT: '示例' }
