import type { Prepared } from './api'
import type { DecartCredential } from './decart'
import { isTransientRequestFailure } from '../domain/network.ts'

export type TryOnStartOptions = { vendor: 'XMAX' | 'DECART'; model?: string | null; credential?: DecartCredential; capacityRetryBudgetMs?: number; renewCredential?: () => Promise<DecartCredential> }

/** Both real-time providers share the same camera/session lifecycle and page callbacks. */
export interface TryOnVendor {
  start(lease: string, environment: 'china' | 'global', prepared: Prepared, options?: TryOnStartOptions): Promise<void>
  change(prepared: Prepared): Promise<void>
  stop(): Promise<void>
}

/**
 * Audited private seam in exactly @xmaxai/web-sdk 1.1.5. The SDK exposes neither dependency injection nor a custom
 * control URL publicly. Keep its RTC/session decoding intact, replace only the HTTP service BEFORE any connection.
 * Never supply a provider key to the browser. An ABI mismatch is fatal, never a fallback to direct upstream calls.
 */
function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error('实时 SDK 适配不匹配，请联系管理员。')
  return value as Record<string, unknown>
}
export type ControlRequest = (path: string, init: RequestInit) => Promise<unknown>
export function bindControlPlane(manager: unknown, lease: () => string, request: ControlRequest) {
  const connection = object(object(manager).connectionManager)
  const session = object(object(connection.dependencies).sessionService)
  const original = object(session.apiService)
  if (typeof session.createSession !== 'function' || typeof session.heartbeatSession !== 'function' || typeof session.closeSession !== 'function' || typeof original.post !== 'function') throw new Error('实时 SDK 版本不受支持。')
  const call = async (method: string, path: string, body?: unknown) => {
    const id = lease()
    if (!/^[a-f0-9-]{36}$/.test(id) || !(/^\/session$/.test(path) && method === 'POST' || /^\/session\/[A-Za-z0-9_-]+\/heartbeat$/.test(path) && method === 'PUT' || /^\/session\/[A-Za-z0-9_-]+$/.test(path) && method === 'DELETE')) throw new Error('试穿授权未就绪或控制操作无效。')
    const endpoint = `/api/tryon/sessions/${id}/sdk${path}`
    if (method !== 'PUT') return request(endpoint, { method, body: method === 'POST' ? '{}' : undefined, keepalive: method === 'DELETE' })
    const payload = body === undefined ? undefined : JSON.stringify(body)
    const heartbeat = () => request(endpoint, { method, body: payload, signal: AbortSignal.timeout(4_000) })
    // SDK 1.1.5 tears down the connection on any heartbeat rejection. Retry only the keepalive for this same lease.
    try { return await heartbeat() }
    catch (error) {
      if (!isTransientRequestFailure(error)) throw error
      await pause(1_000)
      if (lease() !== id) throw error
      return heartbeat()
    }
  }
  const bridge = {
    post: (path: string) => call('POST', path),
    put: (path: string, body?: unknown) => call('PUT', path, body),
    delete: (path: string) => call('DELETE', path),
    get: () => Promise.reject(new Error('不支持此控制操作。')),
  }
  if (!Reflect.set(session, 'apiService', bridge) || session.apiService !== bridge) throw new Error('实时 SDK 控制面绑定失败。')
}

const SENDER_RACE = 'did not retain WebRTC video sender parameters'
const isSenderRace = (cause: unknown) => cause instanceof Error && cause.message.includes(SENDER_RACE)
const pause = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms) })

/**
 * SDK 1.1.1 reads sender parameters straight back and treats any difference as fatal, while Agora's own adaptation
 * writes the same sender on publish and on a timer. These limits only tune the encoder, so a lost race must not end a
 * paid session: retry briefly, then keep Agora's values. Every other failure, including cancellation, still propagates.
 */
export function tolerateSenderRace(manager: unknown, onDegraded: () => void = () => {}, wait: (ms: number) => Promise<void> = pause) {
  const rtc = object(object(object(object(manager).connectionManager).dependencies).streamController).rtcManager
  const target = object(rtc)
  for (const name of ['configureVideoEncoding', 'restoreCameraSender']) {
    const original = target[name]
    if (typeof original !== 'function') throw new Error('实时 SDK 版本不受支持。')
    const guarded = async (...args: unknown[]) => {
      for (let attempt = 0; ; attempt++) {
        try { return await Reflect.apply(original, target, args) }
        catch (cause) {
          if (!isSenderRace(cause)) throw cause
          if (attempt >= 2) { onDegraded(); return undefined }
          await wait(150 * (attempt + 1))
        }
      }
    }
    if (!Reflect.set(target, name, guarded) || target[name] !== guarded) throw new Error('实时 SDK 控制面绑定失败。')
  }
}
