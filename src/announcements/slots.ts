// 公告的纯逻辑：位置、频率、级别文案、正文分段、按钮目标、跨位置去重、弹窗先后。不碰 DOM、不发请求，便于单测。
// 设计见 smart-closet-server docs/design/2026-12-17-公告：投放位置、曝光与阅读统计设计.md；接口形状见 4.1、7 节。

export const NOTICE_SLOTS = ['POPUP', 'TOP_BAR', 'TODAY_BANNER', 'TRY_BANNER', 'LOGIN', 'INBOX'] as const
export type NoticeSlot = typeof NOTICE_SLOTS[number]
/** /active 返回的位置（没有 LOGIN，登录页走公开接口）。 */
export const ACTIVE_SLOTS = ['POPUP', 'TOP_BAR', 'TODAY_BANNER', 'TRY_BANNER', 'INBOX'] as const
export type ActiveSlot = typeof ACTIVE_SLOTS[number]
export type NoticeFrequency = 'ONCE' | 'DAILY' | 'EVERY_OPEN' | 'UNTIL_CLOSED'
export type NoticeLevel = 'INFO' | 'FEATURE' | 'EVENT' | 'IMPORTANT'
export type NoticePlatform = 'MOBILE' | 'DESKTOP' | 'PWA' | 'APP'
export type NoticeEventType = 'IMPRESSION' | 'READ' | 'CLICK' | 'DISMISS'
export type NoticeAction = { text: string; url: string }

export type Notice = {
  id: string
  contentVersion: number
  level: NoticeLevel
  title: string
  summary: string | null
  body: string | null
  imageUrl: string | null
  thumbUrl: string | null
  action: NoticeAction | null
  closable: boolean
  slot: NoticeSlot
  /** 该位置的生效频率；INBOX 为 null。服务端没给时按 EVERY_OPEN。 */
  frequency: NoticeFrequency | null
  /** 只有消息中心（INBOX）的项带：是否已读。 */
  read?: boolean
  startsAtMs: number
  endsAtMs: number
}
/** 消息中心列表与详情多出的两个字段。 */
export type InboxNotice = Notice & { read: boolean; ended: boolean }
/** /active 的 INBOX 项带 read。 */
export type ActiveNotices = { enabled: boolean; slots: Record<ActiveSlot, Notice[]>; unread: number; popupToday: boolean }
export type NoticeEvent = { id: string; contentVersion: number; slot: NoticeSlot; type: NoticeEventType }

export const emptySlots = (): Record<ActiveSlot, Notice[]> => ({ POPUP: [], TOP_BAR: [], TODAY_BANNER: [], TRY_BANNER: [], INBOX: [] })
export const DISABLED: ActiveNotices = { enabled: false, slots: emptySlots(), unread: 0, popupToday: false }

const FREQUENCIES: readonly string[] = ['ONCE', 'DAILY', 'EVERY_OPEN', 'UNTIL_CLOSED']
const LEVELS: readonly string[] = ['INFO', 'FEATURE', 'EVENT', 'IMPORTANT']
const LEVEL_LABEL: Record<NoticeLevel, string> = { INFO: '', FEATURE: '新功能', EVENT: '活动', IMPORTANT: '重要' }
/** 小标签文字；一般公告不显示标签。 */
export const levelLabel = (level: NoticeLevel): string => LEVEL_LABEL[level] ?? ''

/** 横幅类位置每次最多显示的条数上限（后台可调 1～3）。 */
export const BANNER_MAX = 3

function asNotice(raw: unknown, slot: NoticeSlot): Notice | null {
  const r = raw as Partial<Notice> | null
  if (!r || typeof r.id !== 'string' || !r.id || typeof r.title !== 'string') return null
  const action = r.action && typeof r.action.url === 'string' && r.action.url ? { text: String(r.action.text || '去看看'), url: r.action.url } : null
  return {
    id: r.id, contentVersion: Number(r.contentVersion) || 1, level: LEVELS.includes(String(r.level)) ? r.level as NoticeLevel : 'INFO',
    title: r.title, summary: r.summary || null, body: r.body || null, imageUrl: r.imageUrl || null, thumbUrl: r.thumbUrl || null,
    action, closable: r.closable !== false, slot, frequency: FREQUENCIES.includes(String(r.frequency)) ? r.frequency as NoticeFrequency : null,
    ...(slot === 'INBOX' && typeof r.read === 'boolean' ? { read: r.read } : {}), startsAtMs: Number(r.startsAtMs) || 0, endsAtMs: Number(r.endsAtMs) || 0,
  }
}
export function toNotice(raw: unknown, slot: NoticeSlot = 'INBOX'): Notice | null { return asNotice(raw, (raw as Notice | null)?.slot ?? slot) }
export function toInboxNotice(raw: unknown): InboxNotice | null {
  const n = asNotice(raw, 'INBOX'); if (!n) return null
  const r = raw as Partial<InboxNotice>
  return { ...n, slot: 'INBOX', read: r.read === true, ended: r.ended === true }
}
const list = <T>(items: unknown, map: (raw: unknown) => T | null): T[] => Array.isArray(items) ? items.map(map).filter((n): n is T => n !== null) : []

/** 把 /active 的响应整理成固定形状；缺的位置补空数组，坏的条目丢掉。 */
export function normalizeActive(raw: unknown): ActiveNotices {
  const r = raw as { enabled?: boolean; slots?: Record<string, unknown>; unread?: number; popupToday?: boolean } | null
  if (!r || r.enabled === false) return { ...DISABLED, slots: emptySlots() }
  const slots = emptySlots()
  for (const slot of ACTIVE_SLOTS) slots[slot] = list(r.slots?.[slot], n => asNotice(n, slot))
  return { enabled: true, slots, unread: Math.max(0, Number(r.unread) || 0), popupToday: r.popupToday === true }
}

// ---- 正文：纯文本，空行分段，`- ` 开头为列表（A4）。渲染时只用文本节点，不用 v-html。

export type BodyBlock = { type: 'p'; text: string } | { type: 'ul'; items: string[] }
export function parseBody(body: string | null | undefined): BodyBlock[] {
  const blocks: BodyBlock[] = []
  for (const chunk of String(body ?? '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    let text: string[] = [], items: string[] = []
    const flushText = () => { if (text.length) blocks.push({ type: 'p', text: text.join('\n') }); text = [] }
    const flushItems = () => { if (items.length) blocks.push({ type: 'ul', items }); items = [] }
    for (const line of chunk.split('\n').map(l => l.trimEnd())) {
      if (!line.trim()) continue
      if (line.startsWith('- ')) { flushText(); items.push(line.slice(2).trim()) }
      else { flushItems(); text.push(line.trim()) }
    }
    flushText(); flushItems()
  }
  return blocks
}
/** 横幅、顶部条的第二行：有摘要用摘要，没有就取正文第一段截断。 */
export function noticeSummary(n: Pick<Notice, 'summary' | 'body'>, max = 40): string {
  const source = n.summary || parseBody(n.body).find((b): b is Extract<BodyBlock, { type: 'p' }> => b.type === 'p')?.text || ''
  const text = source.replace(/\s+/g, ' ').trim()
  const chars = Array.from(text)
  return chars.length > max ? chars.slice(0, max).join('') + '…' : text
}

// ---- 按钮：站内路由或 https；其他一概不理（服务端已校验，这里再守一道）。

const ROUTE_RE = /^\/[A-Za-z0-9/_\-?=&.]{0,199}$/
export type ActionTarget = { kind: 'route'; to: string } | { kind: 'external'; href: string } | { kind: 'none' }
export function actionTarget(url: string | null | undefined): ActionTarget {
  if (!url) return { kind: 'none' }
  if (ROUTE_RE.test(url) && !url.startsWith('//')) return { kind: 'route', to: url }
  if (/^https:\/\/[^\s/]+/i.test(url)) return { kind: 'external', href: url }
  return { kind: 'none' }
}

// ---- 平台与版本（只用于服务端的受众判断与按平台计数）

export function detectPlatform(env: { native?: boolean; standalone?: boolean; coarse?: boolean; width?: number }): NoticePlatform {
  if (env.native) return 'APP'
  if (env.standalone) return 'PWA'
  return env.coarse && (env.width ?? 1024) < 1024 ? 'MOBILE' : 'DESKTOP'
}

// ---- 取数节奏：启动与回到前台时拉，10 分钟内不重拉；路由切换不重拉（9.1）。
export const REFRESH_MS = 10 * 60_000
export const shouldRefresh = (now: number, loadedAt: number, ttl = REFRESH_MS): boolean => !loadedAt || now - loadedAt >= ttl

// ---- 位置里显示哪些

export const hiddenKey = (slot: NoticeSlot, id: string, version: number) => `${slot}|${id}|${version}`

/**
 * 同一屏不重复（4.3）：一条公告投了多个位置时，只在优先的位置出现——弹窗（真的弹出过）> 顶部条 > 横幅；消息中心不参与。
 * 只在当前页面会话内去重，下次打开照服务端的频率规则。
 */
export function dedupeSlots(slots: Record<ActiveSlot, Notice[]>, popped: ReadonlySet<string> = new Set()): Record<ActiveSlot, Notice[]> {
  // 只有弹窗真的弹出过的公告才让位；因 A9 被跳过、没弹出的，顶部条和横幅照常显示。
  const taken = new Set<string>(popped)
  const keep = (items: Notice[]) => items.filter(n => !taken.has(n.id))
  const claim = (items: Notice[]) => { for (const n of items) taken.add(n.id) }
  const popup = slots.POPUP
  const bar = keep(slots.TOP_BAR); claim(bar)
  const today = keep(slots.TODAY_BANNER), tryHub = keep(slots.TRY_BANNER)
  return { POPUP: popup, TOP_BAR: bar, TODAY_BANNER: today, TRY_BANNER: tryHub, INBOX: slots.INBOX }
}
/** 去掉这次会话里已经点 × 关掉的；再按位置上限截断（顶部条与横幅最多 3，弹窗 1）。 */
export function visibleIn(slots: Record<ActiveSlot, Notice[]>, slot: ActiveSlot, hidden: ReadonlySet<string>, popped: ReadonlySet<string> = new Set()): Notice[] {
  const items = dedupeSlots(slots, popped)[slot].filter(n => !hidden.has(hiddenKey(slot, n.id, n.contentVersion)))
  return slot === 'POPUP' ? items.slice(0, 1) : slot === 'INBOX' ? items : items.slice(0, BANNER_MAX)
}

// ---- 登录页：没有服务端记录，频率由浏览器 localStorage 记（4.4，键 yuda.notice.v1）

export const LOGIN_KEY = 'yuda.notice.v1'
/** 服务端没给 frequency 时登录页按“每次打开”。 */
export const LOGIN_FREQUENCY: NoticeFrequency = 'EVERY_OPEN'
export type LoginRecord = { day?: string; dismissed?: boolean }
export type LoginMemory = Record<string, LoginRecord>
type Store = Pick<Storage, 'getItem' | 'setItem'> | undefined
const loginKeyOf = (n: Pick<Notice, 'id' | 'contentVersion'>) => `${n.id}:${n.contentVersion}`
/** 上海日期 YYYY-MM-DD，与服务端“每天一次”同口径。 */
export const shanghaiDay = (ms: number) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10)

export function readLoginMemory(store: Store = globalThis.localStorage): LoginMemory {
  try {
    const parsed = JSON.parse(store?.getItem(LOGIN_KEY) || '{}') as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as LoginMemory : {}
  } catch { return {} }
}
/** 只留当前这一条，避免浏览器里越攒越多。存储不可用就当没记。 */
export function writeLoginMemory(n: Pick<Notice, 'id' | 'contentVersion'>, record: LoginRecord, store: Store = globalThis.localStorage) {
  try { store?.setItem(LOGIN_KEY, JSON.stringify({ [loginKeyOf(n)]: record })) } catch { /* storage blocked */ }
}
export function passesFrequency(frequency: NoticeFrequency, record: LoginRecord | undefined, nowMs: number): boolean {
  switch (frequency) {
    case 'ONCE': return !record?.day
    case 'DAILY': return record?.day !== shanghaiDay(nowMs)
    case 'UNTIL_CLOSED': return !record?.dismissed
    default: return true
  }
}
export function loginVisible(n: Notice, memory: LoginMemory, nowMs: number, frequency: NoticeFrequency = n.frequency ?? LOGIN_FREQUENCY): boolean {
  return passesFrequency(frequency, memory[loginKeyOf(n)], nowMs)
}
export const loginShown = (n: Notice, nowMs: number): LoginRecord => ({ ...(readLoginMemory()[loginKeyOf(n)] ?? {}), day: shanghaiDay(nowMs) })

// ---- A9：和其他弹窗的先后。强制更新 > 先改密码 > 新手指引 / 首次体验 > 公告弹窗；
// 前面的在场时公告弹窗等到下次打开，不排队接着弹。

export const POPUP_DELAY_MS = 1500
export type PopupContext = {
  /** 当前页面是否允许弹（与新手指引同一张排除表：/welcome、登录注册、镜头试穿、/admin 不弹）。 */
  pathAllowed: boolean
  updateRequired: boolean
  accountStale: boolean
  passwordRequired: boolean
  /** 这个浏览器看过新手指引（yuda.guide.v2）；没看过说明导览马上要弹。 */
  guideSeen: boolean
  guideRunning: boolean
  /** 衣柜页的“常见单品”引导开着。 */
  guideHeld: boolean
}
/** wait：换到允许的页面再说；skip：本次打开不弹了；go：可以弹。 */
export function popupDecision(c: PopupContext): 'wait' | 'skip' | 'go' {
  if (c.updateRequired || c.accountStale || c.passwordRequired) return 'skip'
  if (!c.pathAllowed) return 'wait'
  if (c.guideRunning || c.guideHeld || !c.guideSeen) return 'skip'
  return 'go'
}

// ---- 顶部滚动横幅：标题放不下时横向滚动，每圈开头停一会儿。

export const MARQUEE_GAP_PX = 48
export const MARQUEE_SPEED = 36
export const MARQUEE_HOLD_MS = 1200
/** 一圈的总时长（毫秒）：开头停留 + 滚过“文字宽 + 间隔”的时间。 */
export function marqueeDuration(textPx: number, gapPx = MARQUEE_GAP_PX, speed = MARQUEE_SPEED, holdMs = MARQUEE_HOLD_MS): number {
  const distance = Math.max(0, textPx) + Math.max(0, gapPx)
  return Math.round(holdMs + (speed > 0 ? distance / speed * 1000 : 0))
}
/** 开头停留占一圈的比例（0～1），给 CSS 缓动函数做“先停后走”。 */
export function marqueeHoldRatio(textPx: number, gapPx = MARQUEE_GAP_PX, speed = MARQUEE_SPEED, holdMs = MARQUEE_HOLD_MS): number {
  const total = marqueeDuration(textPx, gapPx, speed, holdMs)
  return total > 0 ? Math.min(1, holdMs / total) : 0
}

// ---- 日期文案：今天、昨天，其余“12月3日”，跨年带年份。按上海日历日计，与服务端一致。

const shanghaiParts = (ms: number) => { const d = new Date(ms + 8 * 3600_000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), n: Math.floor((ms + 8 * 3600_000) / 86_400_000) } }
export function noticeDayText(ms: number, nowMs: number): string {
  if (!ms) return ''
  const day = shanghaiParts(ms), now = shanghaiParts(nowMs)
  if (day.n === now.n) return '今天'
  if (day.n === now.n - 1) return '昨天'
  return `${day.y === now.y ? '' : `${day.y}年`}${day.m}月${day.d}日`
}
