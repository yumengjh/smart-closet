import { ApiError } from '../domain/apiError'
import { mediaUrl } from '../services/urls'
import { request, usingMocks } from '../services/api'
import { webBuild } from '../services/version'
import { DISABLED, emptySlots, normalizeActive, toInboxNotice, toNotice, type ActiveNotices, type InboxNotice, type Notice, type NoticeEvent, type NoticePlatform } from './slots'

/**
 * 公告接口（smart-closet-server 设计 2026-12-17-公告 第七节）。总开关关闭时整个 /api/announcements* 返回 404，
 * 前端当作没有公告，不报错。图片地址由服务端给相对路径，这里转成可直接用的地址。
 */
export type InboxPage = { items: InboxNotice[]; page: number; size: number; total: number; unread: number }

const withUrls = <T extends Notice>(n: T): T => ({ ...n, imageUrl: mediaUrl(n.imageUrl) ?? null, thumbUrl: mediaUrl(n.thumbUrl) ?? null })
const query = (platform: NoticePlatform) => `platform=${platform}&webVersion=${encodeURIComponent(webBuild.version)}`
async function orDisabled<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try { return await run() } catch (cause) { if (cause instanceof ApiError && cause.status === 404) return fallback; throw cause }
}

// ---- 演示模式假数据：界面演示不连服务端，公告也用示例（已读、关闭只在内存里）
const DAY = 86_400_000
const demoNotice = (id: string, slot: Notice['slot'], extra: Partial<Notice>): Notice => ({
  id, contentVersion: 1, level: 'INFO', title: '', summary: null, body: null, imageUrl: null, thumbUrl: null, action: null, closable: true, slot, frequency: slot === 'POPUP' ? 'ONCE' : 'UNTIL_CLOSED',
  startsAtMs: Date.now() - DAY, endsAtMs: Date.now() + 30 * DAY, ...extra,
})
const demo = {
  popup: demoNotice('demo-popup', 'POPUP', { level: 'FEATURE', title: '镜头试穿上线了', summary: '打开摄像头，实时看衣服穿在身上', body: '现在可以在“试穿”里切到镜头试穿。\n\n- 挑一件或一套衣服\n- 点“打开镜头”，对着镜子站好\n\n画面只在试穿时使用。', action: { text: '去看看', url: '/try?mode=live' } }),
  banner: demoNotice('demo-banner', 'TODAY_BANNER', { level: 'EVENT', title: '本周穿搭打卡', summary: '连续记录 3 天穿搭，看看这个月的日历', body: '在“今天”选一套穿上，日历会替你记下来。', action: { text: '去看看', url: '/calendar' } }),
  bar: demoNotice('demo-bar', 'TOP_BAR', { level: 'IMPORTANT', title: '今晚 23:00 短暂维护', summary: '预计 10 分钟，期间无法保存', body: '维护期间请不要保存搭配。\n\n维护结束后会自动恢复。' }),
}
const demoRead = new Set<string>()
const demoInbox = (): InboxNotice[] => [demo.popup, demo.banner, demo.bar].map(n => ({ ...n, slot: 'INBOX' as const, frequency: null, read: demoRead.has(n.id), ended: false }))
const demoActive = (): ActiveNotices => ({
  enabled: true, slots: { ...emptySlots(), POPUP: [demo.popup], TOP_BAR: [demo.bar], TODAY_BANNER: [demo.banner], INBOX: demoInbox() },
  unread: demoInbox().filter(n => !n.read).length, popupToday: false,
})
export const markDemoRead = (id: string) => { demoRead.add(id) }

export const announcementApi = {
  active: async (platform: NoticePlatform): Promise<ActiveNotices> => {
    if (usingMocks) return demoActive()
    const result = await orDisabled(() => request<unknown>(`/api/announcements/active?${query(platform)}`), null)
    if (result === null) return { ...DISABLED, slots: emptySlots() }
    const active = normalizeActive(result)
    return { ...active, slots: Object.fromEntries(Object.entries(active.slots).map(([slot, items]) => [slot, items.map(withUrls)])) as ActiveNotices['slots'] }
  },
  /** 登录页：公开接口，最多 1 条。 */
  login: async (platform: NoticePlatform): Promise<Notice[]> => {
    if (usingMocks) return []
    const result = await orDisabled(() => request<{ items?: unknown[] }>(`/api/announcements/public?slot=LOGIN&${query(platform)}`), { items: [] })
    return (Array.isArray(result.items) ? result.items : []).map(raw => toNotice(raw, 'LOGIN')).filter((n): n is Notice => n !== null).map(withUrls).slice(0, 1)
  },
  /** 平台与版本随请求带上：带平台或版本条件的公告，服务端靠它们判断列表与详情里能不能看到。 */
  list: async (platform: NoticePlatform, page = 1, size = 20): Promise<InboxPage> => {
    if (usingMocks) { const items = demoInbox(); return { items, page: 1, size, total: items.length, unread: items.filter(n => !n.read).length } }
    const result = await orDisabled(() => request<Partial<InboxPage>>(`/api/announcements?page=${page}&size=${size}&${query(platform)}`), { items: [], page, size, total: 0, unread: 0 })
    const items = (Array.isArray(result.items) ? result.items : []).map(toInboxNotice).filter((n): n is InboxNotice => n !== null).map(withUrls)
    return { items, page: result.page ?? page, size: result.size ?? size, total: result.total ?? items.length, unread: Math.max(0, Number(result.unread) || 0) }
  },
  /** 对本人不可见时服务端 404 ANNOUNCEMENT_NOT_FOUND（总开关关闭也是 404），这里都返回 null。 */
  get: async (platform: NoticePlatform, id: string): Promise<InboxNotice | null> => {
    if (usingMocks) return demoInbox().find(n => n.id === id) ?? null
    const raw = await orDisabled(() => request<unknown>(`/api/announcements/${encodeURIComponent(id)}?${query(platform)}`), null)
    const n = raw === null ? null : toInboxNotice(raw)
    return n ? withUrls(n) : null
  },
  /** 上报行为；服务端返回 204。keepalive 用于页面隐藏时补发。 */
  sendEvents: async (platform: NoticePlatform, events: NoticeEvent[], keepalive = false): Promise<void> => {
    if (usingMocks || !events.length) return
    await orDisabled(() => request<void>('/api/announcements/events', { method: 'POST', body: JSON.stringify({ platform, webVersion: webBuild.version, events }), keepalive }), undefined)
  },
}
