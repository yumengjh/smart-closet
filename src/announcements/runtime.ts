// 公告上报的接线：把 tracker 接到接口、当前平台与当前页面。管理员页面（/admin*）、演示模式不报。
import { usingMocks } from '../services/api'
import { isNative } from '../services/native'
import { useClosetStore } from '../stores/closet'
import { announcementApi } from './api'
import { detectPlatform, type NoticePlatform } from './slots'
import { createTracker } from './tracker'

export function currentPlatform(): NoticePlatform {
  if (typeof window === 'undefined') return 'DESKTOP'
  return detectPlatform({
    native: isNative(), standalone: window.matchMedia?.('(display-mode: standalone)').matches,
    coarse: window.matchMedia?.('(pointer: coarse)').matches, width: window.innerWidth,
  })
}

export const tracker = createTracker({
  send: (platform, events, keepalive) => announcementApi.sendEvents(platform, events, keepalive),
  platform: currentPlatform,
  enabled: () => !usingMocks && !window.location.pathname.startsWith('/admin'),
  signedIn: () => useClosetStore().isSignedIn,
})

if (typeof document !== 'undefined') {
  // 页面隐藏、关闭时把没发出去的补发出去（keepalive 让请求在页面卸载后也能完成）。
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void tracker.flush(true) })
  window.addEventListener('pagehide', () => { void tracker.flush(true) })
}
