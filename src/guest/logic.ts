// 游客试搭页（/start）的纯逻辑：预设性别口径、试搭请求校验、预设拼图位置。不碰网络与浏览器对象。
import type { GuestSex, SnapshotPreset, TryRequest, GuestOccasion } from './types.ts'

export const MIN_PICKS = 5
export const MAX_TRY = 30

/** 快照预设的 gender 取值 FEMALE / MALE / null，统一成预设库口径（女款 / 男款），好直接用 rankPresets。 */
export function presetGender(value: string | null | undefined): '女款' | '男款' | null {
  return value === 'FEMALE' || value === '女款' ? '女款' : value === 'MALE' || value === '男款' ? '男款' : null
}
export type GuestPreset = SnapshotPreset & { displayUrl: string; gender: string | null }
export const presetView = (p: SnapshotPreset): GuestPreset => ({ ...p, gender: presetGender(p.gender), displayUrl: p.thumbUrl })

export type TryProblem = 'FEW' | 'MANY' | null
export const tryProblem = (count: number): TryProblem => count < MIN_PICKS ? 'FEW' : count > MAX_TRY ? 'MANY' : null
export function tryRequest(snapshot: string, presetIds: string[], occasion: GuestOccasion, styles: string[], sex: GuestSex | null): TryRequest {
  return { snapshot, presetIds: [...presetIds], occasion, styles: styles.slice(0, 3), sex }
}

const ROLE_OF_GROUP: Record<string, string> = { 上装: 'TOP', 外套: 'OUTER', 下装: 'BOTTOM', 连体: 'ONE_PIECE', 鞋: 'SHOES' }
/** 预设的拼图位置：按衣柜位置分组对应到推荐里的部位；配饰与其他放在角落。 */
export const roleOfGroup = (group: string) => ROLE_OF_GROUP[group] ?? 'ACCESSORY'
