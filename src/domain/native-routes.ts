// 原生应用里的路由决策（smart-closet-server 设计“原生应用：Capacitor 双端设计”五.2、五.3）。纯逻辑，不 import Capacitor。

/** 底部导航的几个根页面与登录、首次体验：在这里按返回键退到后台，而不是在页面之间来回跳。 */
export const ROOT_PATHS: readonly string[] = ['/today', '/wardrobe', '/try', '/fitting', '/settings', '/login', '/welcome', '/start']

export type BackAction = 'close-overlay' | 'back' | 'home' | 'minimize'

/**
 * Android 返回键：先关打开的弹层或抽屉，再路由后退；在根页面退到后台。
 * 没有可后退的记录又不在根页面（例如从通知或旧链接直接进到子页面）时回到账号设置的首页。
 */
export function backAction(state: { overlayOpen: boolean; path: string; canGoBack: boolean }): BackAction {
  if (state.overlayOpen) return 'close-overlay'
  if (ROOT_PATHS.includes(state.path) || state.path === '/') return 'minimize'
  return state.canGoBack ? 'back' : 'home'
}

/** /admin 与其子页面：应用内暂不开放（N7），管理员请用网页版。 */
export function isAdminPath(path: string): boolean {
  return path === '/admin' || path.startsWith('/admin/')
}
