// 游客数据源拦下一个请求时抛出的错误：页面不当作失败处理，全局监听据此打开注册面板（GuestAuthSheet）。
// 继承 ApiError 是为了和现有的错误处理兼容（status、code 都在），message 是一句友好的说明而不是报错文字。
import { ApiError } from '../domain/apiError.ts'
import type { GuestReason } from './types.ts'

export const GUEST_SIGN_UP = 'GUEST_SIGN_UP'
export const GUEST_LOCAL_LIMIT = 'GUEST_LOCAL_LIMIT'
export const GUEST_GATE_TEXT = '注册后就能用这个功能'
export const GUEST_GATE_EVENT = 'guest-gate'

export class GuestGateError extends ApiError {
  readonly reason: GuestReason
  /** 用户主动发起的操作才弹面板；页面后台读取的接口只拦下、不弹。 */
  readonly open: boolean
  constructor(reason: GuestReason, open = true) {
    super(GUEST_GATE_TEXT, 401, GUEST_SIGN_UP)
    this.name = 'GuestGateError'; this.reason = reason; this.open = open
  }
}
export const isGuestGate = (cause: unknown): cause is GuestGateError => cause instanceof GuestGateError || (cause as { code?: string } | null)?.code === GUEST_SIGN_UP
/** 本机上限：message 就是要给用户看的那句话，页面照常显示。 */
export class GuestLimitError extends ApiError {
  constructor(max: number) { super(`这台设备上最多存 ${max} 条，注册后不限`, 400, GUEST_LOCAL_LIMIT); this.name = 'GuestLimitError' }
}
