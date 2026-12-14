import { apiUrl } from '../services/urls'
import { clientFetch } from '../services/clientFetch'
import { createUuid } from '../domain/id'
import type { InspirationItem } from '../services/inspirations'
import { pumpUploads, savePhoto } from '../services/quickIntake'

// 老版接口没有裁图内坐标，按四周各扩 6% 的未夹边裁图估算。
const cropInset = 0.06 / 1.12

/**
 * “收进种草”（体验改版，用户 2026-11-23 确认）：把拆出的某一件的裁剪图当作一张衣物照片，走现有快速入柜，
 * 标为种草。照片里有人时，快速入柜会自动用 AI 整理成干净的单品图（personInterference → 增强）。
 * 用户逐件点击后，只传该件的裁图与目标位置、品类和颜色。
 */
export async function wantFromCrop(owner: string, item: Pick<InspirationItem, 'cropUrl' | 'cropTarget' | 'category' | 'primaryColor'>) {
  if (!item.cropUrl) throw new Error('这一件没有可用的小图。')
  const response = await clientFetch(apiUrl(item.cropUrl), { credentials: 'include' })
  if (!response.ok) throw new Error('这一件的小图没有拿到，请重试。')
  const blob = await response.blob()
  const category = item.category.trim()
  const label = [category, item.primaryColor.trim()].filter(Boolean).join('·').slice(0, 40)
  const box = item.cropTarget ?? { x: cropInset, y: cropInset, width: 1 - 2 * cropInset, height: 1 - 2 * cropInset }
  const file = new File([blob], `${category || 'inspiration-item'}.png`, { type: blob.type || 'image/png' })
  await savePhoto(owner, file, 'BASE_READY', createUuid(), false, true, { kind: 'BOX', ...box, ...(label ? { label } : {}) })
  void pumpUploads(() => owner)
}
