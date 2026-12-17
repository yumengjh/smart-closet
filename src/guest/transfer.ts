// 登录后一键转移（POST /api/me/guest-transfer）：已登录接口，带幂等键。成功后清掉本机记录。
import { request } from '../services/api'
import { readGuest, clearGuest, readPrefs, newId } from './local'
import type { GuestData, GuestOccasion, TransferRequest, TransferResponse } from './types'
import { ref } from 'vue'

/** 本次会话刚完成转移的结果（首次体验据此跳过已经填过的步骤）。 */
export const guestTransferred = ref<{ garments: number; outfits: number; sex: boolean; styles: boolean } | null>(null)

/** 请求体：单品是挑过的与试搭里用到的并集（最多 30 件）；SHOWCASE 类搭配不转。 */
export function buildTransfer(data: GuestData, visitorId: string | null): TransferRequest {
  const ids = new Set(data.picks)
  const outfits: { occasion: GuestOccasion; presetIds: string[] }[] = []
  for (const want of data.wants) if (want.kind === 'TRY') { outfits.push({ occasion: want.occasion, presetIds: want.presetIds }); want.presetIds.forEach(id => ids.add(id)) }
  return { visitorId, presetIds: [...ids].slice(0, 30), profile: { sex: data.profile.sex, styles: data.profile.styles }, outfits: outfits.slice(0, 20) }
}

export async function transferGuest(): Promise<TransferResponse> {
  const data = readGuest()
  const key = data.transferKey ?? newId()
  const result = await request<TransferResponse>('/api/me/guest-transfer', {
    method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(buildTransfer(data, readPrefs().visitorId)),
  })
  clearGuest()
  guestTransferred.value = { garments: result.garments.imported + result.garments.skipped, outfits: result.outfits.saved, sex: result.profile.sexSet, styles: result.profile.stylesSet }
  return result
}
