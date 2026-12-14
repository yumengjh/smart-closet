// 原生应用的请求标识（smart-closet-server 设计“原生应用：Capacitor 双端设计”N6）：应用的每个请求带
// X-Closet-Client: <ios|android>/<x.y.z>，服务端 AppClientGate 据此判断是否低于 closet.app.min-version。
// 这里只放纯逻辑，不 import Capacitor，便于 node --test 单测；平台判断与插件调用只在 services/native.ts。

export const CLIENT_HEADER = 'X-Closet-Client'
export const APP_UPDATE_REQUIRED = 'APP_UPDATE_REQUIRED'

export type NativePlatform = 'ios' | 'android' | 'web'

/**
 * 应用版本号的数字部分，与服务端 AppClientGate 一致：必须是 x.y.z 三段数字。
 * "v1.4.0"、"1.4.0-rc.1" 取 "1.4.0"；"2.0"、"dev" 取不出，返回 undefined（不带头，服务端当作网页请求）。
 */
export function clientVersion(version: string | undefined): string | undefined {
  const match = /^v?(\d{1,9}\.\d{1,9}\.\d{1,9})(?![\d.]*\d)/.exec((version || '').trim())
  return match?.[1]
}

/** 请求头的值，例如 "ios/1.4.0"；网页或版本号不可用时返回 undefined。 */
export function clientHeaderValue(platform: NativePlatform | string | undefined, version: string | undefined): string | undefined {
  if (platform !== 'ios' && platform !== 'android') return undefined
  const value = clientVersion(version)
  return value ? `${platform}/${value}` : undefined
}

/** 426 且 code 为 APP_UPDATE_REQUIRED：应用版本过低，统一弹一次“请更新”。 */
export function isUpdateRequired(status: number, code: unknown): boolean {
  return status === 426 && code === APP_UPDATE_REQUIRED
}

/** 写进系统缓存目录再交给分享面板的文件名：去掉路径与非法字符，保留扩展名，过长截断。 */
export function cacheFileName(name: string, fallback = 'yuda.png'): string {
  const cleaned = (name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim()
  if (!cleaned) return fallback
  if (cleaned.length <= 80) return cleaned
  const dot = cleaned.lastIndexOf('.')
  const ext = dot > 0 && cleaned.length - dot <= 8 ? cleaned.slice(dot) : ''
  return cleaned.slice(0, 80 - ext.length) + ext
}

/** 用户在系统分享面板里点了取消：不当作失败提示。 */
export function isShareCancel(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return /cancel/i.test(message) || (error instanceof Error && error.name === 'AbortError')
}
