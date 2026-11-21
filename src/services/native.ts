// 原生应用（iOS / Android，Capacitor）的唯一入口（smart-closet-server 设计“原生应用：Capacitor 双端设计”N4、N5、五.2）。
// 其他文件不得 import '@capacitor/*'（tests/native.test.ts 守护），只经这里判断平台、调用插件，模式同 analytics.ts。
// 网页构建（VITE_NATIVE 不为 true）时 NATIVE_BUILD 是常量 false（vite.config.ts 显式定义）。插件的动态 import 一律写在
// `if (NATIVE_BUILD) { … }` 里，或只被这样的块引用：网页产物随死代码裁掉它们，不生成也不加载 Capacitor 的代码块。
import type { Router } from 'vue-router'
import { message } from 'ant-design-vue'
import { cacheFileName, clientHeaderValue, isShareCancel, type NativePlatform } from '../domain/native-client'
import { backAction, isAdminPath } from '../domain/native-routes'
import { clientFetch, setClientHeader } from './clientFetch'

const NATIVE_BUILD = import.meta.env.VITE_NATIVE === 'true'

/**
 * Capacitor 的原生运行时在页面脚本之前注入 window.Capacitor（@capacitor/core 导出的 Capacitor 也建立在它上面），
 * 读它可以同步判断平台：第一个请求发出前就要带上 X-Closet-Client，也不必为此把 @capacitor/core 放进首屏。
 */
type Bridge = { isNativePlatform?: () => boolean; getPlatform?: () => string }
const bridge = () => (globalThis as { Capacitor?: Bridge }).Capacitor

export function isNative(): boolean {
  return NATIVE_BUILD && bridge()?.isNativePlatform?.() === true
}

export function nativePlatform(): NativePlatform {
  if (!isNative()) return 'web'
  const platform = bridge()?.getPlatform?.()
  return platform === 'ios' || platform === 'android' ? platform : 'web'
}

/** X-Closet-Client 的值（"ios/1.4.0"）；网页返回 undefined。 */
export function clientHeader(): string | undefined {
  return isNative() ? clientHeaderValue(nativePlatform(), __APP_VERSION__) : undefined
}

const nativeOnly = (name: string) => new Error(`${name} 只用于原生应用。`)

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'))
    reader.readAsDataURL(blob)
  })
}

/**
 * 把文件写进系统缓存目录，交给系统分享面板（用户可以在那里存到相册或发给别人）。
 * 返回 false 表示用户取消；其他失败抛出。只在原生环境调用，网页继续用各处原来的保存与分享。
 */
export async function shareFile(file: Blob, name = file instanceof File ? file.name : 'yuda.png'): Promise<boolean> {
  if (NATIVE_BUILD) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const { uri } = await Filesystem.writeFile({ path: `share/${cacheFileName(name)}`, data: await base64Of(file), directory: Directory.Cache, recursive: true })
    try { await Share.share({ files: [uri] }); return true }
    catch (error) { if (isShareCancel(error)) return false; throw error }
  }
  throw nativeOnly('shareFile')
}

/**
 * 保存图片：用 WebView 自己的 fetch 读取（带登录 Cookie，与 <img> 同一条路），再走 shareFile。
 * 不用 Filesystem.downloadFile：它走原生网络栈，不一定带上 WebView 的会话 Cookie。
 */
export async function saveImage(url: string, name: string): Promise<boolean> {
  if (NATIVE_BUILD) {
    const response = await clientFetch(url, { credentials: 'include' })
    if (!response.ok) throw new Error('图片暂时无法保存，请稍后重试。')
    return shareFile(await response.blob(), name)
  }
  throw nativeOnly('saveImage')
}

export async function shareText(text: string): Promise<boolean> {
  if (NATIVE_BUILD) {
    const { Share } = await import('@capacitor/share')
    try { await Share.share({ text }); return true }
    catch (error) { if (isShareCancel(error)) return false; throw error }
  }
  throw nativeOnly('shareText')
}

/** 原生里保存图片：失败给一句提示（默认用全局 message，组件可传自己的 App.useApp().message.error），用户取消不提示。 */
export async function saveImageWithNotice(url: string, name: string, fail: (text: string) => unknown = text => message.error(text)) {
  try { await saveImage(url, name) } catch { fail('暂时无法保存，请稍后重试。') }
}

export type HapticKind = 'light' | 'medium' | 'success'

/** 轻触反馈：原生用系统触感；网页仍是 navigator.vibrate(webMs)，与改动前相同。 */
export function haptic(kind: HapticKind, webMs: number) {
  if (NATIVE_BUILD && isNative()) {
    void import('@capacitor/haptics').then(({ Haptics, ImpactStyle, NotificationType }) => kind === 'success'
      ? Haptics.notification({ type: NotificationType.Success })
      : Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light })).catch(() => { /* 触感可选 */ })
    return
  }
  try { navigator.vibrate?.(webMs) } catch { /* Vibration is optional. */ }
}

/** Android 返回键；返回取消监听的函数。网页什么也不做。 */
export async function onBackButton(handler: (event: { canGoBack: boolean }) => void): Promise<() => void> {
  if (NATIVE_BUILD && isNative()) {
    const { App } = await import('@capacitor/app')
    const listener = await App.addListener('backButton', handler)
    return () => { void listener.remove() }
  }
  return () => {}
}

/** 打开着的弹层：Ant Design Vue 的对话框、抽屉、图片预览，以及衣物速览、助手、添加菜单、送出动画这些自绘弹层。 */
const OVERLAYS = '.ant-modal-wrap, .ant-drawer-open, .ant-image-preview-wrap, .garment-quick, .send-off, #closet-assistant, .mobile-add.open'

function topOverlay(): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>(OVERLAYS)].filter(el => el.getClientRects().length && getComputedStyle(el).display !== 'none').at(-1)
}

/** 用 Esc 关闭：这些弹层本来就响应 Esc；不允许 Esc 关闭的（如账号已切换）照旧不关。 */
function closeOverlay(overlay: HTMLElement) {
  const target = overlay.querySelector<HTMLElement>('.ant-modal, .ant-drawer-content-wrapper') ?? overlay
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }))
}

async function handleBack(router: Router, canGoBack: boolean) {
  const overlay = topOverlay()
  // vue-router 在 history.state.back 记着上一页；没有就说明这是应用内的第一页。
  const hasPrevious = canGoBack && Boolean((window.history.state as { back?: unknown } | null)?.back)
  const action = backAction({ overlayOpen: Boolean(overlay), path: router.currentRoute.value.path, canGoBack: hasPrevious })
  if (action === 'close-overlay' && overlay) closeOverlay(overlay)
  else if (action === 'back') router.back()
  else if (action === 'home') void router.replace('/today')
  else if (action === 'minimize' && NATIVE_BUILD) { const { App } = await import('@capacitor/app'); await App.minimizeApp() }
}

/** 状态栏跟随深浅主题（主题写在 <html data-theme>，见 stores/theme）。 */
async function statusBarFollowsTheme() {
  if (NATIVE_BUILD) {
    const { StatusBar, Style } = await import('@capacitor/status-bar')
    const apply = () => {
      const dark = document.documentElement.dataset.theme === 'dark'
      void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {})
      if (nativePlatform() === 'android') void StatusBar.setBackgroundColor({ color: dark ? '#0d0d0d' : '#fafaf9' }).catch(() => {})
    }
    apply()
    new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  }
}

/** /admin* 在应用内暂不开放（N7），路由守卫调用：返回 true 表示拦下，并提示去网页版。 */
export function blockedInApp(path: string): boolean {
  if (!isNative() || !isAdminPath(path)) return false
  message.info('请在网页版使用')
  return true
}

/**
 * main.ts 在创建应用之前调用：先写好 X-Closet-Client（第一个请求就要带），再异步接上状态栏、启动图与返回键。
 * 网页环境什么也不做。
 */
export function setupNativeShell(router: Router) {
  if (NATIVE_BUILD && isNative()) {
    setClientHeader(clientHeader())
    void statusBarFollowsTheme().catch(() => {})
    // 首个路由就绪、首屏画出来之后再收起启动图（capacitor.config.ts 关了自动隐藏），避免露出空白页；
    // 网络慢、首个路由迟迟不就绪时最多等 5 秒。
    const hideSplash = () => { void import('@capacitor/splash-screen').then(({ SplashScreen }) => SplashScreen.hide()).catch(() => {}) }
    void router.isReady().then(() => requestAnimationFrame(hideSplash), hideSplash)
    setTimeout(hideSplash, 5000)
    void onBackButton(({ canGoBack }) => { void handleBack(router, canGoBack) }).catch(() => {})
  }
}
