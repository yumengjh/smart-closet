// 游客埋点的攒批逻辑（设计“怎么记，才不费资源”）：事件先攒在本机，满 20 条或页面隐藏时一次发出。纯逻辑，不碰网络。
// 事件名与属性以 server 的 analytics/guest-events.json 为准；这里只放客户端会发的那些，属性不合格就丢掉这一项。
export const BATCH_SIZE = 20
export const QUEUE_LIMIT = 100
export const CLIENT_EVENTS = ['visit', 'page', 'variant_switch', 'swipe', 'try_open', 'auth_prompt', 'register_click', 'login_click', 'registered', 'local_clear'] as const
export type GuestEventName = typeof CLIENT_EVENTS[number]
export type GuestEventProps = Partial<{ occasion: string; variant: string; reason: string; step: string; dir: string; count: number; from: string }>

const ENUMS: Record<string, readonly string[]> = {
  occasion: ['DAILY', 'COMMUTE', 'DATE', 'TRAVEL', 'SPORT'], variant: ['FEMALE', 'MALE', 'DEFAULT'],
  reason: ['WANT', 'ADD', 'ASSISTANT', 'SEARCH', 'RENDER', 'LIVE', 'SAVE', 'ME'], step: ['sex', 'feel', 'pick', 'result'],
  dir: ['left', 'right'], from: ['banner', 'nav', 'card', 'sheet'],
}
/** 只留白名单里的键与值；整数 count 限 0～1000。 */
export function cleanProps(props: GuestEventProps | undefined): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const [key, value] of Object.entries(props ?? {})) {
    if (key === 'count') { if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1000) out.count = value }
    else if (typeof value === 'string' && ENUMS[key]?.includes(value)) out[key] = value
  }
  return out
}

export type WireGuestEvent = { name: GuestEventName; route: string; atMs: number; props: Record<string, string | number> }
export type GuestBatch = { referrer: string | null; landing: string | null; events: WireGuestEvent[] }

/** 页面路由模板：以 / 开头、不超过 64 字符，不带查询与片段。 */
export const validRoute = (route: unknown): route is string => typeof route === 'string' && route.startsWith('/') && route.length <= 64 && !/[?#\s]/.test(route)

/** 来源只取域名：外站才报，自己的站点和非 http(s) 不报。 */
export function referrerHost(referrer: string, ownHost: string): string | null {
  if (!referrer) return null
  try {
    const url = new URL(referrer)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    const host = url.hostname.toLowerCase()
    return host && host !== ownHost.toLowerCase() && host.length <= 253 ? host : null
  } catch { return null }
}

export class GuestBatcher {
  private items: WireGuestEvent[] = []
  private meta: { referrer: string | null; landing: string | null } | null = null
  private readonly send: (batch: GuestBatch) => void | Promise<unknown>
  private readonly now: () => number
  constructor(send: (batch: GuestBatch) => void | Promise<unknown>, now: () => number = Date.now) { this.send = send; this.now = now }
  get size() { return this.items.length }
  /** 第一次打开时的来源与落地页，随下一批一起发，只发一次。 */
  setLanding(referrer: string | null, landing: string | null) { this.meta ??= { referrer, landing } }
  /** 返回是否已攒满一批（调用方据此立即 flush）。 */
  push(name: GuestEventName, route: string, props?: GuestEventProps): boolean {
    if (!(CLIENT_EVENTS as readonly string[]).includes(name) || !validRoute(route)) return false
    this.items.push({ name, route, atMs: this.now(), props: cleanProps(props) })
    if (this.items.length > QUEUE_LIMIT) this.items.splice(0, this.items.length - QUEUE_LIMIT)
    return this.items.length >= BATCH_SIZE
  }
  /** 发出所有已攒的事件，每批最多 20 条；发送失败静默丢弃，不重试。 */
  async flush() {
    while (this.items.length) {
      const events = this.items.splice(0, BATCH_SIZE)
      const meta = this.meta ?? { referrer: null, landing: null }; this.meta = null
      try { await this.send({ ...meta, events }) } catch { /* 失败不重试、不提示 */ }
    }
  }
  clear() { this.items = [] }
}
