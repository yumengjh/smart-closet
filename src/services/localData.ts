// 设置里的“本机数据”：只清这台设备上的缓存和设置，云端的衣柜、搭配与账号数据不动。
// 图片缓存是以 yuda-img 开头的 Cache Storage；全部数据还包括其他 yuda- 缓存、本地与会话存储、鱼搭自己的 IndexedDB 与 Service Worker。
const IMAGE_PREFIX = 'yuda-img'
const ALL_PREFIX = 'yuda-'
// 浏览器没有按站点列出的统一接口，鱼搭自己建过的 IndexedDB 都以这些前缀命名。
const DB_PREFIXES = ['yuda', 'yixu', 'closet']

async function deleteCaches(prefix: string): Promise<number> {
  if (typeof caches === 'undefined') return 0
  const names = (await caches.keys()).filter(name => name.startsWith(prefix))
  await Promise.all(names.map(name => caches.delete(name)))
  return names.length
}

/** 清空图片缓存，返回删除的缓存个数。 */
export const clearImageCache = () => deleteCaches(IMAGE_PREFIX)

/** 本机缓存用了多少字节；浏览器不支持时返回 null（界面就不显示）。 */
export async function cacheUsageBytes(): Promise<number | null> {
  try {
    const usage = (await navigator.storage?.estimate?.())?.usage
    return typeof usage === 'number' && Number.isFinite(usage) ? usage : null
  } catch { return null }
}

export function megabytes(bytes: number): string {
  const mb = bytes / 1024 / 1024
  return mb < 0.1 ? '不到 0.1' : mb < 10 ? mb.toFixed(1) : String(Math.round(mb))
}

/** 清掉这台设备上鱼搭的全部本机数据（不含登出，登出由调用方做）。每一步失败都不影响后面的步骤。 */
export async function clearAllLocalData(): Promise<void> {
  try { await deleteCaches(ALL_PREFIX) } catch { /* 继续 */ }
  try { localStorage.clear() } catch { /* 无法访问时跳过 */ }
  try { sessionStorage.clear() } catch { /* 无法访问时跳过 */ }
  try {
    const list = await indexedDB?.databases?.()
    for (const db of list || []) {
      const name = db.name || ''
      if (name && DB_PREFIXES.some(prefix => name.toLowerCase().startsWith(prefix))) indexedDB.deleteDatabase(name)
    }
  } catch { /* 不支持枚举就跳过 */ }
  try {
    const registrations = await navigator.serviceWorker?.getRegistrations?.()
    await Promise.all((registrations || []).map(registration => registration.unregister()))
  } catch { /* 继续 */ }
}
