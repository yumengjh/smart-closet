/**
 * 扫一扫拍下的照片存在本机（IndexedDB），刷新、离开页面都还在；只按账号读自己的。
 * 收进衣柜后标为 saved，用户点「清掉已入柜」或删掉才真正删除。照片不上传，直到点「收进衣柜」。
 */
import type { ShotGarment } from './scanShots'

export type StoredShot = { id: string; owner: string; blob: Blob; width: number; height: number; garments: ShotGarment[]; pick: number; status: 'ready' | 'saved' | 'error'; error?: string; created: number }

let database: Promise<IDBDatabase> | undefined
function db() {
  return database ||= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('yuda.scan-shots.v1', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('shots', { keyPath: 'id' })
    open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error)
  })
}
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T> | void) {
  const tx = (await db()).transaction('shots', mode), request = action(tx.objectStore('shots'))
  return new Promise<T>((resolve, reject) => { tx.oncomplete = () => resolve(request ? request.result : undefined as T); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error) })
}

export async function loadShots(owner: string) { return ((await run<StoredShot[]>('readonly', store => store.getAll())) || []).filter(s => s.owner === owner).sort((a, b) => a.created - b.created) }
export const putShot = (shot: StoredShot) => run('readwrite', store => { store.put(shot) })
export const deleteShots = (ids: string[]) => run('readwrite', store => { for (const id of ids) store.delete(id) })
