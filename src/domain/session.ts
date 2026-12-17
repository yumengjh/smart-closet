export type SessionUser = { username: string; displayName?: string | null; role?: 'ADMIN' | 'USER'; mustChangePassword: boolean; portableLogin?: boolean; /** 行为分析：统计开启时由 /api/auth/me 返回；管理员恒为 optOut=true。 */ analytics?: { optOut: boolean }; /** 邮件开启时由 /api/auth/me 返回（server#296）。 */ emailBound?: boolean; emailMasked?: string | null }

/** 游客体验开启、没登录时放行的页面（设计“用户端”）；其余页面照常跳登录。/start 是游客的试搭页。 */
export const GUEST_PATHS = ['/', '/today', '/wardrobe', '/try', '/try/album', '/settings', '/help', '/start']

export function sessionRedirect(path: string, user: SessionUser | null, guestEnabled = false) {
  // 意见反馈允许没登录时打开（server 设计 2026-11-23-用户反馈）；找回密码 /forgot 只给没登录时用（server#296）。
  if (!user) {
    if (['/login', '/register', '/forgot', '/feedback'].includes(path)) return undefined
    return guestEnabled && GUEST_PATHS.includes(path) ? undefined : '/login'
  }
  if (user.mustChangePassword) return path === '/settings' ? undefined : '/settings?firstLogin=1'
  // /start 只给游客用，已登录的人访问时回首页。
  return ['/login', '/register', '/forgot'].includes(path) ? '/' : path === '/start' ? '/' : undefined
}

export const canUseCloset = (user: SessionUser | null) => Boolean(user && !user.mustChangePassword)
