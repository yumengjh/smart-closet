/** Structured server failures, still compatible with existing Error handlers. */
export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly retryAfter: string | null
  /** 注销中的账号登录时（ACCOUNT_CLOSING）带的删除时间。 */
  readonly purgeAtMs?: number
  constructor(message: string, status: number, code?: string, retryAfter: string | null = null, purgeAtMs?: number) {
    super(message)
    this.name = 'ApiError'; this.status = status; this.code = code; this.retryAfter = retryAfter; this.purgeAtMs = purgeAtMs
  }
}
