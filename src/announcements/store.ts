import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { mayPoll } from '../domain/accountSession'
import { announcementApi, markDemoRead, type InboxPage } from './api'
import { currentPlatform, tracker } from './runtime'
import { DISABLED, emptySlots, hiddenKey, shouldRefresh, visibleIn, type ActiveNotices, type ActiveSlot, type InboxNotice, type Notice, type NoticeSlot } from './slots'

/**
 * 公告（设计 9.1）：启动与回到前台时拉一次 /active，10 分钟内不重拉，路由切换不重拉。
 * 换账号时丢掉旧答案：每个请求记下发起时的 generation，只有它仍是当前代才能写入（与处理中心通知同一做法）。
 */
export const useAnnouncementStore = defineStore('announcements', () => {
  const enabled = ref(false)
  const slots = ref<Record<ActiveSlot, Notice[]>>(emptySlots())
  const unread = ref(0)
  const loadedAt = ref(0)
  /** 这次会话里点 × 关掉的（位置|公告|版本），横幅、顶部条不再出现；下次打开由服务端按频率决定。 */
  const hidden = ref(new Set<string>())
  /** 弹窗这次会话已经弹过的公告，不再重开。 */
  const popped = ref(new Set<string>())
  /** 详情（手机底部抽屉、电脑居中弹窗）正在看的公告。 */
  const detail = ref<{ notice: Notice; slot: NoticeSlot } | null>(null)
  let generation = 0
  let inflight: Promise<void> | null = null

  const visibleFor = (slot: ActiveSlot): Notice[] => visibleIn(slots.value, slot, hidden.value, popped.value)
  const popup = computed(() => visibleFor('POPUP').find(n => !popped.value.has(n.id)) ?? null)

  function apply(active: ActiveNotices) { enabled.value = active.enabled; slots.value = active.slots; unread.value = active.unread; loadedAt.value = Date.now() }

  /** force 为 false 时遵守 10 分钟间隔；已有请求在途就复用。 */
  function refresh(force = false): Promise<void> {
    if (!force && !shouldRefresh(Date.now(), loadedAt.value)) return Promise.resolve()
    if (inflight) return inflight
    const mine = generation
    inflight = announcementApi.active(currentPlatform()).then(active => { if (mine === generation) apply(active) })
      .catch(() => { /* 公告拿不到就当没有，不打扰用户；下次回到前台再试 */ })
      .finally(() => { inflight = null })
    return inflight
  }
  function start() { generation++; inflight = null; void refresh(true) }
  function stop() {
    generation++; inflight = null; tracker.reset()
    apply({ ...DISABLED, slots: emptySlots() }); loadedAt.value = 0
    hidden.value = new Set(); popped.value = new Set(); detail.value = null
  }
  /** 回到前台时调用：标签页被切回、窗口重新获得焦点。 */
  function wake() { if (document.visibilityState === 'visible' && mayPoll() && loadedAt.value) void refresh() }

  /** 处理中心“公告”分组：直接用 /active 的 INBOX 与 read，未读在前。 */
  const inbox = computed(() => [...slots.value.INBOX.filter(n => !n.read), ...slots.value.INBOX.filter(n => n.read)])

  /** wasUnread：列表里没有这条时（/notices 页点开）由调用方告知它原来是否未读。 */
  function markRead(id: string, wasUnread?: boolean) {
    markDemoRead(id)
    const item = slots.value.INBOX.find(n => n.id === id)
    const unreadBefore = item ? item.read === false : wasUnread === true
    if (item) item.read = true
    if (unreadBefore) unread.value = Math.max(0, unread.value - 1)
  }
  /** 打开详情：上报一次“阅读”（会话内去重），本地先把红点减掉。 */
  function openDetail(notice: Notice, slot: NoticeSlot) {
    detail.value = { notice, slot }
    reportRead(notice, slot)
  }
  function closeDetail() { detail.value = null }
  function reportRead(notice: Notice, slot: NoticeSlot) {
    tracker.track({ id: notice.id, contentVersion: notice.contentVersion, slot, type: 'READ' })
    markRead(notice.id, (notice as { read?: boolean }).read === false)
  }
  function impression(notice: Notice, slot: NoticeSlot) { tracker.track({ id: notice.id, contentVersion: notice.contentVersion, slot, type: 'IMPRESSION' }) }
  function click(notice: Notice, slot: NoticeSlot) { tracker.track({ id: notice.id, contentVersion: notice.contentVersion, slot, type: 'CLICK' }) }
  /** 点 ×：上报“关闭”，并在本次会话里从这个位置拿掉。 */
  function dismiss(notice: Notice, slot: NoticeSlot) {
    tracker.track({ id: notice.id, contentVersion: notice.contentVersion, slot, type: 'DISMISS' })
    hidden.value = new Set(hidden.value).add(hiddenKey(slot, notice.id, notice.contentVersion))
  }
  function markPopped(notice: Notice) { popped.value = new Set(popped.value).add(notice.id) }

  return { enabled, slots, unread, hidden, detail, inbox, popup, visibleFor, refresh, start, stop, wake, markRead, openDetail, closeDetail, reportRead, impression, click, dismiss, markPopped }
})
