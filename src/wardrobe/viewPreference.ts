// 衣柜排序与筛选跟随账号（server 设计 2026-12-02-账号偏好「衣柜排序与筛选」，迁移 V96）。
// 只存排序、全部/已拥有/种草、品类/颜色/季节、图片风格与标签；搜索词、以图搜图、页码和滚动位置不存。
import type { WardrobeViewPref } from '../services/api'
import { DEFAULT_SORT, SORT_OPTIONS } from './sort.ts'

type Store = Pick<Storage, 'getItem' | 'removeItem'>
/** Before V96 the sort and the ownership tab were kept on this device only. */
const LEGACY_SORT_KEY = 'yixu.wardrobe-sort.v1'
const LEGACY_OWNERSHIP_KEY = 'yuda.wardrobe-ownership.v1'

/** Drops defaults and empty values so two views that look the same compare equal. */
export function compactView(view: WardrobeViewPref | null | undefined): WardrobeViewPref {
  const out: WardrobeViewPref = {}
  if (!view) return out
  if (view.sort && view.sort !== DEFAULT_SORT && SORT_OPTIONS.some(option => option.value === view.sort)) out.sort = view.sort
  if (view.ownership && view.ownership !== 'ALL') out.ownership = view.ownership
  for (const key of ['category', 'color', 'season'] as const) { const values = view[key]?.filter(Boolean); if (values?.length) out[key] = [...values] }
  if (view.imageStyle) out.imageStyle = view.imageStyle
  if (view.tag) out.tag = view.tag
  return out
}

export const sameView = (a: WardrobeViewPref | null | undefined, b: WardrobeViewPref | null | undefined) => JSON.stringify(compactView(a)) === JSON.stringify(compactView(b))

/** The old per-device sort and ownership tab, if this device has either. */
export function legacyView(store: Store | undefined = local()): WardrobeViewPref | null {
  try {
    const sort = store?.getItem(LEGACY_SORT_KEY)
    const ownership = store?.getItem(LEGACY_OWNERSHIP_KEY)
    const view: WardrobeViewPref = {}
    if (sort && SORT_OPTIONS.some(option => option.value === sort)) view.sort = sort
    if (ownership === 'OWNED' || ownership === 'WANTED') view.ownership = ownership
    return Object.keys(view).length ? view : null
  } catch { return null }
}

export function clearLegacyView(store: Store | undefined = local()) {
  try { store?.removeItem(LEGACY_SORT_KEY); store?.removeItem(LEGACY_OWNERSHIP_KEY) } catch { /* storage blocked */ }
}

function local(): Store | undefined { try { return globalThis.localStorage } catch { return undefined } }
