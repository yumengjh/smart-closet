// 游客专用接口（/api/guest/**、/api/app/guest）的封装。游客页面只经这里发请求，不碰正式接口，
// 也不经 services/api.ts 的 request()：那里收到 401 会把页面带去登录页，而游客页面遇到 401 不跳转。
import { ApiError } from '../domain/apiError'
import { clientFetch } from '../services/clientFetch'
import { currentCsrfToken, ensureCsrfToken } from '../services/api'
import { apiUrl } from '../services/urls'
import { readPrefs } from './local'
import type { GuestSnapshot, GuestStatus, TryRequest, TryResponse } from './types'
import type { GuestBatch } from './events'

const VISITOR = 'X-Guest-Visitor'

async function guestRequest<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<T> {
  const post = init.method === 'POST'
  const headers: Record<string, string> = { [VISITOR]: readPrefs().visitorId }
  if (post) {
    headers['Content-Type'] = 'application/json'
    const token = await ensureCsrfToken()
    if (token) headers['X-XSRF-TOKEN'] = token
  }
  const response = await clientFetch(apiUrl(path), { method: init.method ?? 'GET', credentials: 'include', headers, body: post ? JSON.stringify(init.body ?? {}) : undefined })
  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { code?: string; message?: string }
    throw new ApiError(data.message || `请求失败 (${response.status})`, response.status, data.code, response.headers.get('Retry-After'))
  }
  return response.status === 204 ? undefined as T : await response.json() as T
}

export const guestApi = {
  status: () => guestRequest<GuestStatus>('/api/app/guest'),
  snapshot: (version: string) => guestRequest<GuestSnapshot>(`/api/guest/snapshots/${encodeURIComponent(version)}`),
  tryOn: (body: TryRequest) => guestRequest<TryResponse>('/api/guest/try', { method: 'POST', body }),
}

/** 批量埋点：页面隐藏时也要发出，所以用 keepalive 的 fetch（sendBeacon 带不了 CSRF 与访客 id 请求头）。失败静默。 */
export async function postGuestEvents(batch: GuestBatch, unloading = false): Promise<void> {
  const token = unloading ? currentCsrfToken() : await ensureCsrfToken()
  await clientFetch(apiUrl('/api/guest/events'), {
    method: 'POST', credentials: 'include', keepalive: true,
    headers: { 'Content-Type': 'application/json', [VISITOR]: readPrefs().visitorId, ...(token ? { 'X-XSRF-TOKEN': token } : {}) },
    body: JSON.stringify(batch),
  })
}
