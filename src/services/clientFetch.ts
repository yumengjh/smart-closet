// 所有发往后端的 fetch 共用的出口（smart-closet-server 设计“原生应用：Capacitor 双端设计”N6）。
// 原生应用启动时由 services/native.ts 写入 X-Closet-Client 的值；网页从不写入，这里就原样调用 fetch，行为与改动前一致。
// 这个文件不判断平台、不引入 Capacitor，也不读构建期环境变量，测试可以直接打包它。
import { fetchWithRetry } from '../domain/network.ts'
import { CLIENT_HEADER, isUpdateRequired } from '../domain/native-client.ts'

/** 应用版本过低（426 APP_UPDATE_REQUIRED）时派发一次；ClosetShell 收到后弹出“请更新”。 */
export const APP_UPDATE_REQUIRED_EVENT = 'closet-app-update-required'

let client: string | undefined
let updateNoticed = false

export function isAppUpdateRequired() { return updateNoticed }

/** 只由 services/native.ts 在原生环境调用。 */
export function setClientHeader(value: string | undefined) { client = value }

/** 收到 426 APP_UPDATE_REQUIRED 时派发一次提示事件；fetch 之外的请求（如 XMLHttpRequest 上传）也调用它。 */
export function noteAppUpdate(status: number, code: unknown) {
  if (updateNoticed || !isUpdateRequired(status, code)) return
  updateNoticed = true
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(APP_UPDATE_REQUIRED_EVENT))
}

function noticeUpdate(response: Response): Response {
  if (response.status === 426 && !updateNoticed) {
    void response.clone().json().then((data: { code?: string } | null) => noteAppUpdate(response.status, data?.code), () => { /* 不是 JSON 的 426 不是版本门槛 */ })
  }
  return response
}

/** 需要自己设请求头的地方（XMLHttpRequest）用：原生应用是 { 'X-Closet-Client': … }，网页是空对象。 */
export function clientHeaders(): Record<string, string> {
  return client ? { [CLIENT_HEADER]: client } : {}
}

/** fetch 的替身：原生应用追加 X-Closet-Client 并留意 426；网页直接 fetch(input, init)。 */
export function clientFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  if (!client) return fetch(input, init)
  const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined))
  headers.set(CLIENT_HEADER, client)
  return fetch(input, { ...init, headers }).then(noticeUpdate)
}

/** domain/network 的 fetchWithRetry，经由 clientFetch 发出。 */
export function clientFetchWithRetry(url: string, init: RequestInit = {}, options: Parameters<typeof fetchWithRetry>[2] = {}): Promise<Response> {
  return fetchWithRetry(url, init, { fetch: clientFetch, ...options })
}
