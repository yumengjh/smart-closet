import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import {
  actionTarget, dedupeSlots, marqueeDuration, marqueeHoldRatio, noticeDayText, detectPlatform, emptySlots, hiddenKey, levelLabel, loginVisible, noticeSummary, normalizeActive, parseBody,
  passesFrequency, popupDecision, readLoginMemory, shanghaiDay, shouldRefresh, toInboxNotice, visibleIn, writeLoginMemory, LOGIN_KEY, REFRESH_MS,
  type Notice, type NoticeEvent, type PopupContext,
} from '../src/announcements/slots.ts'
import { createTracker, dedupeKey } from '../src/announcements/tracker.ts'

const notice = (id: string, slot: Notice['slot'] = 'TODAY_BANNER', extra: Partial<Notice> = {}): Notice => ({
  id, contentVersion: 1, level: 'INFO', title: `标题${id}`, summary: null, body: null, imageUrl: null, thumbUrl: null, action: null, closable: true, slot, frequency: null, startsAtMs: 0, endsAtMs: 0, ...extra,
})
const memory = () => { const map = new Map<string, string>(); return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) } } }

test('active 响应：缺的位置补空、坏条目丢掉、总开关关闭当没有', () => {
  const n = normalizeActive({ enabled: true, slots: { POPUP: [notice('a', 'POPUP'), { nope: 1 }], TODAY_BANNER: 'x' }, unread: 2, popupToday: true })
  assert.equal(n.enabled, true)
  assert.deepEqual(Object.keys(n.slots).sort(), ['INBOX', 'POPUP', 'TODAY_BANNER', 'TOP_BAR', 'TRY_BANNER'])
  assert.equal(n.slots.POPUP.length, 1)
  assert.deepEqual(n.slots.TODAY_BANNER, [])
  assert.equal(n.unread, 2)
  assert.equal(normalizeActive(null).enabled, false)
  assert.equal(normalizeActive({ enabled: false, slots: { POPUP: [notice('a')] } }).slots.POPUP.length, 0)
  // 条目里没有按钮文字时用默认“去看看”，未知级别按一般公告
  const odd = normalizeActive({ enabled: true, slots: { POPUP: [{ ...notice('b', 'POPUP'), level: 'WHAT', action: { text: '', url: '/try' } }] } }).slots.POPUP[0]
  assert.equal(odd.level, 'INFO'); assert.equal(odd.action?.text, '去看看')
})

test('列表项带 read 与 ended，slot 固定为 INBOX', () => {
  const item = toInboxNotice({ ...notice('x', 'TODAY_BANNER'), read: true, ended: true })
  assert.equal(item?.slot, 'INBOX'); assert.equal(item?.read, true); assert.equal(item?.ended, true)
  assert.equal(toInboxNotice({ title: '没有 id' }), null)
})

test('级别小标签：一般公告不显示', () => {
  assert.equal(levelLabel('INFO'), ''); assert.equal(levelLabel('FEATURE'), '新功能'); assert.equal(levelLabel('EVENT'), '活动'); assert.equal(levelLabel('IMPORTANT'), '重要')
})

test('正文：空行分段，“- ”开头成列表，HTML 与链接原样当文本', () => {
  const blocks = parseBody('第一段\n还是第一段\n\n- 甲\n- 乙\n\n<b>粗</b> [链接](https://x.example)\n- 丙')
  assert.deepEqual(blocks, [
    { type: 'p', text: '第一段\n还是第一段' },
    { type: 'ul', items: ['甲', '乙'] },
    { type: 'p', text: '<b>粗</b> [链接](https://x.example)' },
    { type: 'ul', items: ['丙'] },
  ])
  assert.deepEqual(parseBody(null), []); assert.deepEqual(parseBody('  \n\n '), [])
  assert.deepEqual(parseBody('a\r\n\r\nb'), [{ type: 'p', text: 'a' }, { type: 'p', text: 'b' }])
})

test('摘要：没有摘要取正文第一段并截断', () => {
  assert.equal(noticeSummary({ summary: '摘要', body: '正文' }), '摘要')
  assert.equal(noticeSummary({ summary: null, body: '- 先是列表\n\n这才是第一段' }), '这才是第一段')
  assert.equal(noticeSummary({ summary: null, body: '一二三四五六七八九十' }, 5), '一二三四五…')
  assert.equal(noticeSummary({ summary: null, body: null }), '')
})

test('按钮目标：站内路由或 https，其他不理', () => {
  assert.deepEqual(actionTarget('/try?mode=live'), { kind: 'route', to: '/try?mode=live' })
  assert.deepEqual(actionTarget('https://example.com/a'), { kind: 'external', href: 'https://example.com/a' })
  for (const bad of ['http://example.com', 'javascript:alert(1)', '//evil.example', 'try', '', null, undefined, '/a b']) assert.deepEqual(actionTarget(bad as string), { kind: 'none' }, String(bad))
})

test('平台判断', () => {
  assert.equal(detectPlatform({ native: true, standalone: true }), 'APP')
  assert.equal(detectPlatform({ standalone: true }), 'PWA')
  assert.equal(detectPlatform({ coarse: true, width: 390 }), 'MOBILE')
  assert.equal(detectPlatform({ coarse: true, width: 1200 }), 'DESKTOP')
  assert.equal(detectPlatform({}), 'DESKTOP')
})

test('取数节奏：10 分钟内不重拉', () => {
  assert.equal(shouldRefresh(1000, 0), true)
  assert.equal(shouldRefresh(REFRESH_MS - 1 + 5, 5), false)
  assert.equal(shouldRefresh(REFRESH_MS + 5, 5), true)
})

test('同一屏不重复：只有弹窗真的弹出过的才让位；顶部条 > 横幅；消息中心不参与', () => {
  const slots = emptySlots()
  slots.POPUP = [notice('p', 'POPUP')]
  slots.TOP_BAR = [notice('p', 'TOP_BAR'), notice('b', 'TOP_BAR')]
  slots.TODAY_BANNER = [notice('p'), notice('b'), notice('t')]
  slots.TRY_BANNER = [notice('b', 'TRY_BANNER'), notice('u', 'TRY_BANNER')]
  slots.INBOX = [notice('p', 'INBOX'), notice('b', 'INBOX')]
  // 弹窗没弹出（比如被新手指引挡了）：p 在顶部条照常显示，并且仍让横幅里的 p 让位给顶部条
  const skipped = dedupeSlots(slots)
  assert.deepEqual(skipped.POPUP.map(n => n.id), ['p'])
  assert.deepEqual(skipped.TOP_BAR.map(n => n.id), ['p', 'b'])
  assert.deepEqual(skipped.TODAY_BANNER.map(n => n.id), ['t'])
  assert.deepEqual(skipped.TRY_BANNER.map(n => n.id), ['u'])
  // 弹窗真的弹出了 p：顶部条和横幅都不再出现 p
  const out = dedupeSlots(slots, new Set(['p']))
  assert.deepEqual(out.TOP_BAR.map(n => n.id), ['b'])
  assert.deepEqual(out.TODAY_BANNER.map(n => n.id), ['t'])
  assert.deepEqual(out.INBOX.map(n => n.id), ['p', 'b'])
  assert.deepEqual(visibleIn(slots, 'TOP_BAR', new Set(), new Set(['p'])).map(n => n.id), ['b'])
  assert.deepEqual(visibleIn(slots, 'TOP_BAR', new Set()).map(n => n.id), ['p', 'b'])
})

test('契约增补：公告项带 frequency，INBOX 项带 read', () => {
  const a = normalizeActive({ enabled: true, slots: { POPUP: [{ ...notice('a', 'POPUP'), frequency: 'ONCE' }], TODAY_BANNER: [{ ...notice('b'), frequency: 'BAD' }], INBOX: [{ ...notice('c', 'INBOX'), frequency: null, read: false }, { ...notice('d', 'INBOX'), read: true }] }, unread: 1 })
  assert.equal(a.slots.POPUP[0].frequency, 'ONCE')
  assert.equal(a.slots.TODAY_BANNER[0].frequency, null, '不认识的频率当没给')
  assert.deepEqual(a.slots.INBOX.map(n => n.read), [false, true])
  assert.equal(a.slots.POPUP[0].read, undefined)
})

test('登录页按公告自带的 frequency 在本机判断，缺省每次打开', () => {
  const now = Date.UTC(2026, 11, 17, 3), today = { day: shanghaiDay(now) }
  const mem = (n: Notice, r: object) => ({ [`${n.id}:${n.contentVersion}`]: r })
  const once = notice('o', 'LOGIN', { frequency: 'ONCE' }), daily = notice('d', 'LOGIN', { frequency: 'DAILY' }), until = notice('u', 'LOGIN', { frequency: 'UNTIL_CLOSED' }), every = notice('e', 'LOGIN', { frequency: 'EVERY_OPEN' })
  assert.equal(loginVisible(once, mem(once, today), now), false)
  assert.equal(loginVisible(daily, mem(daily, today), now), false)
  assert.equal(loginVisible(daily, mem(daily, today), now + 86_400_000), true)
  assert.equal(loginVisible(until, mem(until, { dismissed: true }), now), false)
  assert.equal(loginVisible(every, mem(every, { ...today, dismissed: true }), now), true)
  assert.equal(loginVisible(notice('n', 'LOGIN'), mem(notice('n', 'LOGIN'), { ...today, dismissed: true }), now), true, '缺省每次打开')
})

test('位置里显示哪些：关掉的不再出现、弹窗只 1 条、顶部条与横幅最多 3 条，服务端排序不动', () => {
  const slots = emptySlots()
  slots.TOP_BAR = [notice('a', 'TOP_BAR'), notice('b', 'TOP_BAR')]
  slots.TODAY_BANNER = ['1', '2', '3', '4'].map(id => notice(id))
  const none = new Set<string>()
  assert.deepEqual(visibleIn(slots, 'TOP_BAR', none).map(n => n.id), ['a', 'b'])
  slots.POPUP = [notice('x', 'POPUP'), notice('y', 'POPUP')]
  assert.deepEqual(visibleIn(slots, 'POPUP', none).map(n => n.id), ['x'])
  slots.TOP_BAR = ['a', 'b', 'c', 'd'].map(id => notice(id, 'TOP_BAR'))
  assert.deepEqual(visibleIn(slots, 'TOP_BAR', none).map(n => n.id), ['a', 'b', 'c'])
  slots.TOP_BAR = [notice('a', 'TOP_BAR'), notice('b', 'TOP_BAR')]
  assert.deepEqual(visibleIn(slots, 'TODAY_BANNER', none).map(n => n.id), ['1', '2', '3'])
  const hidden = new Set([hiddenKey('TODAY_BANNER', '1', 1), hiddenKey('TOP_BAR', 'a', 1)])
  assert.deepEqual(visibleIn(slots, 'TODAY_BANNER', hidden).map(n => n.id), ['2', '3', '4'])
  assert.deepEqual(visibleIn(slots, 'TOP_BAR', hidden).map(n => n.id), ['b'])
  // 内容版本变了（重新提醒）就是新的一条，之前的关闭不算数
  slots.TODAY_BANNER = [notice('1', 'TODAY_BANNER', { contentVersion: 2 })]
  assert.equal(visibleIn(slots, 'TODAY_BANNER', hidden).length, 1)
})

test('四种频率（登录页在浏览器里按它判断）', () => {
  const now = Date.UTC(2026, 11, 17, 3), tomorrow = now + 86_400_000, lateNight = Date.UTC(2026, 11, 17, 17) // 上海已是 12-18
  assert.equal(shanghaiDay(now), '2026-12-17'); assert.equal(shanghaiDay(lateNight), '2026-12-18')
  assert.equal(passesFrequency('ONCE', undefined, now), true)
  assert.equal(passesFrequency('ONCE', { day: '2026-12-17' }, tomorrow), false)
  assert.equal(passesFrequency('DAILY', { day: '2026-12-17' }, now), false)
  assert.equal(passesFrequency('DAILY', { day: '2026-12-17' }, lateNight), true)
  assert.equal(passesFrequency('EVERY_OPEN', { day: '2026-12-17', dismissed: true }, now), true)
  assert.equal(passesFrequency('UNTIL_CLOSED', { dismissed: true }, now), false)
  assert.equal(passesFrequency('UNTIL_CLOSED', {}, now), true)
})

test('登录页本机记录：键 yuda.notice.v1，只留当前一条，存储坏了不抛', () => {
  const store = memory(), n = notice('l', 'LOGIN')
  assert.deepEqual(readLoginMemory(store), {})
  writeLoginMemory(n, { day: '2026-12-17', dismissed: true }, store)
  assert.deepEqual([...store.map.keys()], [LOGIN_KEY])
  const saved = readLoginMemory(store)
  assert.equal(loginVisible(n, saved, 0), true, '默认每次打开，关掉也只在本页有效')
  assert.equal(loginVisible(n, saved, 0, 'UNTIL_CLOSED'), false)
  assert.equal(loginVisible(notice('l', 'LOGIN', { contentVersion: 2 }), saved, 0, 'UNTIL_CLOSED'), true)
  writeLoginMemory(notice('m', 'LOGIN'), {}, store)
  assert.equal(Object.keys(readLoginMemory(store)).length, 1)
  store.map.set(LOGIN_KEY, '{坏的')
  assert.deepEqual(readLoginMemory(store), {})
  const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
  assert.deepEqual(readLoginMemory(broken), {}); assert.doesNotThrow(() => writeLoginMemory(n, {}, broken))
})

test('A9 弹窗先后：强制更新、改密码、新手指引、首次体验都不在场才弹，不排队', () => {
  const free: PopupContext = { pathAllowed: true, updateRequired: false, accountStale: false, passwordRequired: false, guideSeen: true, guideRunning: false, guideHeld: false }
  assert.equal(popupDecision(free), 'go')
  assert.equal(popupDecision({ ...free, updateRequired: true }), 'skip')
  assert.equal(popupDecision({ ...free, accountStale: true }), 'skip')
  assert.equal(popupDecision({ ...free, passwordRequired: true }), 'skip')
  assert.equal(popupDecision({ ...free, guideSeen: false }), 'skip', '导览马上要弹')
  assert.equal(popupDecision({ ...free, guideRunning: true }), 'skip')
  assert.equal(popupDecision({ ...free, guideHeld: true }), 'skip', '衣柜页“常见单品”引导')
  assert.equal(popupDecision({ ...free, pathAllowed: false }), 'wait', '首次体验等页面离开后再说')
  assert.equal(popupDecision({ ...free, pathAllowed: false, updateRequired: true }), 'skip')
})

const event = (type: NoticeEvent['type'], id = 'a', slot: NoticeEvent['slot'] = 'TODAY_BANNER', contentVersion = 1): NoticeEvent => ({ id, contentVersion, slot, type })
function harness(overrides: { enabled?: () => boolean; signedIn?: () => boolean; fail?: boolean } = {}) {
  const sent: { platform: string; events: NoticeEvent[]; keepalive: boolean }[] = []
  const timers: { run: () => void; ms: number; live: boolean }[] = []
  const tracker = createTracker({
    send: async (platform, events, keepalive) => { sent.push({ platform, events, keepalive }); if (overrides.fail) throw new Error('offline') },
    platform: () => 'MOBILE', enabled: overrides.enabled, signedIn: overrides.signedIn,
    schedule: (run, ms) => { const t = { run, ms, live: true }; timers.push(t); return t },
    cancel: h => { (h as { live: boolean }).live = false },
  })
  const fire = () => { for (const t of timers) if (t.live) { t.live = false; t.run() } }
  return { tracker, sent, timers, fire }
}

test('上报去重：曝光按位置、阅读按公告、关闭按位置、点击每次都报', () => {
  assert.equal(dedupeKey(event('CLICK')), null)
  const { tracker } = harness()
  assert.equal(tracker.track(event('IMPRESSION')), true)
  assert.equal(tracker.track(event('IMPRESSION')), false)
  assert.equal(tracker.track(event('IMPRESSION', 'a', 'POPUP')), true, '另一个位置的曝光单独算')
  assert.equal(tracker.track(event('IMPRESSION', 'a', 'TODAY_BANNER', 2)), true, '新内容版本重新算')
  assert.equal(tracker.track(event('READ')), true)
  assert.equal(tracker.track(event('READ', 'a', 'INBOX')), false, '同一条公告的阅读一个会话一次')
  assert.equal(tracker.track(event('DISMISS')), true)
  assert.equal(tracker.track(event('DISMISS')), false)
  assert.equal(tracker.track(event('CLICK')), true)
  assert.equal(tracker.track(event('CLICK')), true)
})

test('攒批：2 秒一发，满 20 条立即发，每次最多 20 条', async () => {
  const h = harness()
  h.tracker.track(event('IMPRESSION', '1')); h.tracker.track(event('CLICK', '1'))
  assert.equal(h.sent.length, 0); assert.equal(h.timers.length, 1); assert.equal(h.timers[0].ms, 2000)
  h.tracker.track(event('CLICK', '1')); assert.equal(h.timers.length, 1, '同一批只定一个计时器')
  h.fire(); await Promise.resolve()
  assert.equal(h.sent.length, 1); assert.equal(h.sent[0].events.length, 3); assert.equal(h.sent[0].platform, 'MOBILE'); assert.equal(h.sent[0].keepalive, false)

  const full = harness()
  for (let i = 0; i < 25; i++) full.tracker.track(event('CLICK', `n${i}`))
  await full.tracker.flush()
  assert.deepEqual(full.sent.map(s => s.events.length), [20, 5])
  assert.equal(full.tracker.pending(), 0)
})

test('页面隐藏时补发用 keepalive，且不再等计时器', async () => {
  const h = harness()
  h.tracker.track(event('CLICK'))
  await h.tracker.flush(true)
  assert.equal(h.sent.length, 1); assert.equal(h.sent[0].keepalive, true)
  assert.ok(h.timers.every(t => !t.live), '计时器已取消')
  await h.tracker.flush(true); assert.equal(h.sent.length, 1, '没有事件就不发请求')
})

test('发送失败只丢弃，不抛、不重试', async () => {
  const h = harness({ fail: true })
  h.tracker.track(event('CLICK'))
  await assert.doesNotReject(h.tracker.flush())
  assert.equal(h.tracker.pending(), 0); assert.equal(h.sent.length, 1)
})

test('管理员页面与未登录：不记；未登录只报登录页位置', () => {
  const off = harness({ enabled: () => false })
  assert.equal(off.tracker.track(event('IMPRESSION')), false); assert.equal(off.tracker.pending(), 0)
  const anon = harness({ signedIn: () => false })
  assert.equal(anon.tracker.track(event('IMPRESSION', 'a', 'TODAY_BANNER')), false)
  assert.equal(anon.tracker.track(event('IMPRESSION', 'l', 'LOGIN')), true)
})

test('换账号：丢掉没发的，会话内去重重新开始', () => {
  const h = harness()
  h.tracker.track(event('IMPRESSION')); h.tracker.reset()
  assert.equal(h.tracker.pending(), 0); assert.ok(h.timers.every(t => !t.live))
  assert.equal(h.tracker.track(event('IMPRESSION')), true)
})

test('跑马灯一圈时长：开头停留 + 滚过“文字宽 + 间隔”', () => {
  // 文字 312px + 间隔 48px = 360px，36px/s 滚 10 秒，加开头停 1.2 秒
  assert.equal(marqueeDuration(312, 48, 36, 1200), 11_200)
  assert.equal(marqueeDuration(0, 48, 36, 0), Math.round(48 / 36 * 1000))
  assert.equal(marqueeDuration(100, 48, 0, 1200), 1200, '速度为 0 时只剩停留，不出无穷大')
  assert.ok(Math.abs(marqueeHoldRatio(312, 48, 36, 1200) - 1200 / 11_200) < 1e-9)
  assert.ok(marqueeHoldRatio(500) > 0 && marqueeHoldRatio(500) < 1)
})

test('日期文案：今天、昨天，其余“12月3日”，跨年带年份（按上海日历日）', () => {
  const now = Date.UTC(2026, 11, 17, 4)
  assert.equal(noticeDayText(now - 3600_000, now), '今天')
  assert.equal(noticeDayText(Date.UTC(2026, 11, 16, 12), now), '昨天')
  assert.equal(noticeDayText(Date.UTC(2026, 11, 3, 2), now), '12月3日')
  assert.equal(noticeDayText(Date.UTC(2025, 11, 3, 2), now), '2025年12月3日')
  // 上海凌晨 00:30 属于新的一天，UTC 还是前一天 16:30
  assert.equal(noticeDayText(Date.UTC(2026, 11, 16, 16, 30), Date.UTC(2026, 11, 17, 1)), '今天')
  assert.equal(noticeDayText(0, now), '')
})

test('守护：src/announcements 不引用 ant-design-vue 与 @ant-design/icons-vue（用户 2026-12-17 指定自制）', () => {
  const root = join(import.meta.dirname, '..', 'src', 'announcements')
  const files = readdirSync(root).filter(name => name.endsWith('.vue') || name.endsWith('.ts'))
  assert.ok(files.length > 10)
  for (const name of files) {
    const text = readFileSync(join(root, name), 'utf8')
    assert.equal(/ant-design-vue|@ant-design\/icons-vue/.test(text), false, `${name} 不得引用组件库`)
  }
})
