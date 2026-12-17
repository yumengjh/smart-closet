// 游客体验（鱼搭 #322）的接口类型，字段与形状以 server 计划第三节为准。
export type GuestVariant = 'FEMALE' | 'MALE' | 'DEFAULT'
export type GuestOccasion = 'DAILY' | 'COMMUTE' | 'DATE' | 'TRAVEL' | 'SPORT'
export type GuestSex = 'FEMALE' | 'MALE'
export type GuestReason = 'WANT' | 'ADD' | 'ASSISTANT' | 'SEARCH' | 'RENDER' | 'LIVE' | 'SAVE' | 'ME'
export type GuestEntries = { try: boolean; renders: boolean; models: boolean; creations: boolean }

/** GET /api/app/guest：关闭或还没有生效快照时只有 enabled=false。 */
export type GuestStatus = { enabled: boolean; snapshot?: string; variants?: GuestVariant[]; entries?: GuestEntries }

export type SnapshotGarment = { id: string; name: string; role: string; category: string; color: string; styles: string[]; seasons: string[]; thumbUrl: string; imageUrl: string }
export type SnapshotOutfit = { id: string; name: string; garmentIds: string[] }
export type SnapshotToday = { id: string; garmentIds: string[]; highlights: string[] }
export type SnapshotRender = { id: string; name: string | null; outfitId: string | null; thumbUrl: string; imageUrl: string }
export type SnapshotModel = { id: string; name: string | null; thumbUrl: string; imageUrl: string }
export type SnapshotCreation = { id: string; effect: string | null; thumbUrl: string; imageUrl: string }
export type SnapshotVariant = {
  garments: SnapshotGarment[]; outfits: SnapshotOutfit[]; today: Partial<Record<GuestOccasion, SnapshotToday[]>>
  renders: SnapshotRender[]; models: SnapshotModel[]; creations: SnapshotCreation[]
}
export type SnapshotPreset = { id: string; name: string | null; fields: Record<string, string[]>; gender: string | null; styles: string[]; seasons: string[]; thumbUrl: string }
export type GuestSnapshot = { version: string; publishedAtMs: number; season: string; variants: Partial<Record<GuestVariant, SnapshotVariant>>; presets: SnapshotPreset[] }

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
