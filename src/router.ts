import { createRouter, createWebHistory } from 'vue-router'
import { useClosetStore } from './stores/closet'
import { canUseCloset, sessionRedirect } from './domain/session'
import { installPageMemory, landingPath } from './account/preferences'
import { closetApi } from './services/api'
import { installRouteProgress } from './composables/useRouteProgress'
import { page } from './services/analytics'
import { blockedInApp, isNative } from './services/native'
import { legacyCreation, legacyOotd, legacyWorks } from './try/routes'
import { useGuestStore } from './guest/store'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 打开鱼搭先看哪一页跟随账号（server 设计 2026-12-02-账号偏好）：“/”在 beforeEach 里按偏好跳转。
    { path: '/', component: () => import('./views/TodayPage.vue') },
    { path: '/today', component: () => import('./views/TodayPage.vue') },
    { path: '/vip', component: () => import('./views/VipPage.vue') },
    { path: '/try', component: () => import('./views/TryHubPage.vue') },
    { path: '/fitting', component: () => import('./views/TryHubPage.vue') },
    { path: '/try/album', component: () => import('./views/TryAlbumPage.vue') },
    // 试穿与创作合并（server#271）：旧地址保留跳转。
    { path: '/creation', redirect: to => legacyCreation(to.query) },
    { path: '/creation/works', redirect: to => legacyWorks(to.query) },
    { path: '/ootd', redirect: to => legacyOotd(to.query) },
    { path: '/login', component: () => import('./views/LoginPage.vue') },
    { path: '/register', component: () => import('./views/RegisterPage.vue') },
    { path: '/forgot', component: () => import('./views/ForgotPasswordPage.vue') },
    { path: '/welcome', component: () => import('./views/WelcomePage.vue') },
    { path: '/admin', component: () => import('./views/SettingsPage.vue') },
    { path: '/admin/users', component: () => import('./views/AdminUsersPage.vue') },
    { path: '/admin/security-audit', component: () => import('./views/AdminSecurityAuditPage.vue') },
    { path: '/wardrobe', component: () => import('./views/WardrobePage.vue') },
    { path: '/pending', component: () => import('./views/PendingPage.vue') },
    { path: '/tasks', component: () => import('./views/TasksPage.vue') },
    { path: '/outfits', component: () => import('./views/OutfitPage.vue') },
    { path: '/outfits/workspace', component: () => import('./views/OutfitWorkspacePage.vue') },
    { path: '/outfits/:id', component: () => import('./views/OutfitWorkspacePage.vue') },
    { path: '/try-on', component: () => import('./views/TryOnPage.vue') },
    // 百变魔镜（server 设计 2026-12-22）：全屏页面，自制控件。
    { path: '/mirror', component: () => import('./views/MirrorPage.vue') },
    { path: '/help', component: () => import('./views/HelpPage.vue') },
    { path: '/feedback', component: () => import('./views/FeedbackPage.vue') },
    // 公告（server#321）：/notices 登记在埋点页面表里，详情 /notices/:id 是它的子页，不单独统计。
    { path: '/notices', component: () => import('./announcements/NoticesPage.vue') },
    { path: '/notices/:id', component: () => import('./announcements/NoticesPage.vue') },
    { path: '/calendar', component: () => import('./views/CalendarPage.vue') },
    { path: '/settings', component: () => import('./views/SettingsPage.vue') },
    // 游客的试搭页「用你有的衣服搭一套」（没登录才有）；已登录的人在 sessionRedirect 里回首页。
    { path: '/start', component: () => import('./guest/GuestStart.vue') },
    { path: '/batches/:id', component: () => import('./views/BatchPage.vue') },
    { path: '/quick-add', redirect: '/add' },
    { path: '/admin/processing', component: () => import('./views/AdminProcessingPage.vue') },
    { path: '/admin/templates', component: () => import('./views/AdminTemplatesPage.vue') },
    { path: '/admin/ootd-samples', component: () => import('./views/AdminOotdSamplesPage.vue') },
    { path: '/add', component: () => import('./views/AddGarmentPage.vue') },
    // 实验：扫一扫收衣服（不挂入口，见 views/GarmentScanLab.vue）。
    { path: '/lab/scan', component: () => import('./views/GarmentScanLab.vue') },
    // 镜头玩法效果测试：只在本地开发时存在，正式构建不含这一页。
    ...(import.meta.env.DEV ? [{ path: '/lab/plays', component: () => import('./views/MirrorPlaysLab.vue') }] : []),
    { path: '/garment/:id', component: () => import('./views/GarmentPage.vue') },
    { path: '/trash', component: () => import('./views/TrashPage.vue') },
    { path: '/inspirations', component: () => import('./views/InspirationsPage.vue') },
    { path: '/inspirations/:id', component: () => import('./views/InspirationDetailPage.vue') },
    { path: '/collections', component: () => import('./views/CollectionsPage.vue') },
    { path: '/collections/:id', component: () => import('./views/CollectionPage.vue') },
    { path: '/review', component: () => import('./views/ReviewPage.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/today' },
  ],
  // The wardrobe restores its own position after its list has loaded (issue #3); everything else starts at the top.
  scrollBehavior: (to) => to.path === '/wardrobe' ? false : { top: 0, behavior: 'smooth' },
})

const AUTH_PAGES = ['/login', '/register', '/forgot', '/feedback']

installRouteProgress(router)

// 行为分析：重定向路由只在最终落到的页面触发一次；失败的导航不报（#279）。
router.afterEach((to, _from, failure) => { if (!failure) page(to) })
installPageMemory(router)

router.beforeEach(async (to, from) => {
  // 原生应用里 /admin* 暂不开放（N7），首次打开时按账号偏好进入首页。
  if (blockedInApp(to.path)) return from.matched.length ? false : { path: '/', replace: true }
  const closet = useClosetStore()
  const hashParams = new URLSearchParams(window.location.hash.slice(1))
  const portableToken = hashParams.get('portable-login')
  if (portableToken) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    try {
      closet.user = await closetApi.consumePortableLogin(portableToken)
      await closet.refreshUser()
      return { path: to.path, query: to.query, hash: '', replace: true }
    }
    catch (cause) {
      return { path: '/login', query: { portableLink: 'error', portableError: cause instanceof Error ? cause.message : '便携登录暂时无法完成，请稍后重试。' }, replace: true }
    }
  }
  await closet.ensureUser()
  // 游客体验（鱼搭 #322）：没登录时先读开关，开启才放行游客页面；已登录的请求与行为不变。
  const guest = useGuestStore()
  // 快照（第二版）在进入游客页面前加载好：之后原页面的请求由游客数据源回答。登录、注册、找回密码页不需要。
  if (!closet.user && !(isNative() && closet.unreachable)) { await guest.ensureStatus(); if (guest.enabled && !AUTH_PAGES.includes(to.path)) await guest.ensureSnapshot() }
  if ((to.path === '/admin' || to.path.startsWith('/admin/')) && closet.user && closet.user.role !== 'ADMIN') return '/today'
  const destination = sessionRedirect(to.path, closet.user, !closet.user && guest.usable)
  if (!destination && !closet.user && guest.usable && to.path === '/') return { path: '/today', replace: true }
  if (destination) return { ...router.resolve(destination), replace: true }
  if (to.path === '/' && canUseCloset(closet.user)) return { path: await landingPath(), replace: true }
})
