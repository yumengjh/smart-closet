export type PlayCategory = { key: string; name: string }
export type Play = { id: string; name: string; category: string; hint: string; selfPhoto: boolean; coverUrl: string | null; thumbUrl: string | null; /** 只有管理员看得到：还没上架 */ preview: boolean }
export type PlayList = { categories: PlayCategory[]; items: Play[] }

/** 左右滑：在列表里首尾相接。 */
export function neighbor<T extends { id: string }>(items: readonly T[], id: string, step: 1 | -1): T | undefined {
  if (!items.length) return undefined
  const at = items.findIndex(item => item.id === id)
  return items[at < 0 ? 0 : (at + step + items.length) % items.length]
}
export function playTime(seconds: number): string {
  const n = Math.max(0, Math.floor(seconds)), m = Math.floor(n / 60), s = n % 60
  return m ? s ? `${m} 分 ${s} 秒` : `${m} 分钟` : `${s} 秒`
}
