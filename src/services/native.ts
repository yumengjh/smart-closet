// 原生应用（iOS / Android，Capacitor）的唯一入口（smart-closet-server 设计“原生应用：Capacitor 双端设计”N4、N5、五.2）。
// 其他文件不得 import '@capacitor/*'（tests/native.test.ts 守护），只经这里判断平台、调用插件，模式同 analytics.ts。
// 网页构建（VITE_NATIVE 不为 true）时 NATIVE_BUILD 是常量 false（vite.config.ts 显式定义）。插件的动态 import 一律写在
// `if (NATIVE_BUILD) { … }` 里，或只被这样的块引用：网页产物随死代码裁掉它们，不生成也不加载 Capacitor 的代码块。
import type { Router } from 'vue-router'
import { message } from 'ant-design-vue'
import { cacheFileName, clientHeaderValue, isShareCancel, type NativePlatform } from '../domain/native-client'
import { keyboardTracker } from '../domain/native-keyboard'
import { closeTopBackLayer, hasBackLayer } from '../domain/back-layers'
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

type SharedFile = { path: string; type: string; name: string }
type Shell = {
  setBackground(options: { color: string }): Promise<void>
  clearShared(): Promise<void>
  addListener(event: 'sharedImages', handler: (data: { files: SharedFile[] }) => void): Promise<{ remove: () => Promise<void> }>
}

/** 本仓库 android/ 里的小插件（ShellPlugin.java），只有安卓有。 */
async function shellPlugin(): Promise<Shell | undefined> {
  if (NATIVE_BUILD && nativePlatform() === 'android') {
    const { registerPlugin } = await import('@capacitor/core')
    const shell = registerPlugin<Shell>('YudaShell')
    // 插件代理对任何属性都返回函数，直接从 async 函数返回会被当成 Promise，所以只取用到的方法。
    return { setBackground: o => shell.setBackground(o), clearShared: () => shell.clearShared(), addListener: (e, h) => shell.addListener(e, h) }
  }
  return undefined
}

/** 从别的应用分享来的图片（安卓）；返回取消监听的函数。 */
export async function onSharedImages(handler: (files: File[]) => void): Promise<() => void> {
  if (NATIVE_BUILD && isNative()) {
    const [{ Capacitor }, shell] = await Promise.all([import('@capacitor/core'), shellPlugin()])
    const listener = await shell?.addListener('sharedImages', data => {
      void (async () => {
        const files: File[] = []
        for (const item of data.files) {
          try { const response = await clientFetch(Capacitor.convertFileSrc(item.path)); if (response.ok) files.push(new File([await response.blob()], item.name, { type: item.type })) } catch { /* 读不出的跳过 */ }
        }
        await shell.clearShared().catch(() => {})
        handler(files)
      })()
    })
    return () => { void listener?.remove() }
  }
  return () => {}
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

/**
 * 打开着的弹层：Ant Design Vue 的对话框、抽屉、图片预览，自制的原生 dialog，以及衣物速览、助手、添加菜单、公告详情、送出动画。
 * 改名或新增弹层要同步这里（tests/native.test.ts 检查每个类名都还在源码里）；不是弹层的状态用 shell/useBackLayer 登记。
 */
const OVERLAYS = '.ant-modal-wrap, .ant-drawer-open, .ant-image-preview-wrap, .garment-quick, .send-off, #closet-assistant, .add-sheet, .nl, dialog[open]'

function topOverlay(): HTMLElement | undefined {
  const open = [...document.querySelectorAll<HTMLElement>(OVERLAYS)].filter(el => el.getClientRects().length && getComputedStyle(el).display !== 'none')
  // 原生 dialog 由浏览器放在最顶层，与它在文档里的位置无关。
  return open.filter(el => el instanceof HTMLDialogElement).at(-1) ?? open.at(-1)
}

/** 用 Esc 关闭：这些弹层本来就响应 Esc；不允许 Esc 关闭的（如账号已切换）照旧不关。 */
function closeOverlay(overlay: HTMLElement) {
  // 脚本派发的 Esc 不会触发 dialog 的 cancel，这里按浏览器的做法补上：没有被拦下就关闭。
  if (overlay instanceof HTMLDialogElement) {
    if (overlay.dispatchEvent(new Event('cancel', { cancelable: true })) && overlay.open) overlay.close()
    return
  }
  const target = overlay.querySelector<HTMLElement>('.ant-modal, .ant-drawer-content-wrapper') ?? overlay
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }))
}

async function handleBack(router: Router) {
  const overlay = topOverlay()
  // vue-router 在 history.state.back 记着上一页；没有就说明这是应用内的第一页。
  // 不看 WebView 的 canGoBack：它会跳过没有用户点击就产生的历史记录（跳转、异步导航），明明有上一页也答没有。
  const hasPrevious = Boolean((window.history.state as { back?: unknown } | null)?.back)
  const action = backAction({ overlayOpen: Boolean(overlay) || hasBackLayer(), path: router.currentRoute.value.path, canGoBack: hasPrevious })
  if (action === 'close-overlay') { if (overlay) closeOverlay(overlay); else closeTopBackLayer() }
  else if (action === 'back') router.back()
  else if (action === 'home') void router.replace('/')
  else if (action === 'minimize' && NATIVE_BUILD) { const { App } = await import('@capacitor/app'); await App.minimizeApp() }
}

/** 状态栏跟随深浅主题（主题写在 <html data-theme>，见 stores/theme）。 */
async function statusBarFollowsTheme() {
  if (NATIVE_BUILD) {
    const [{ StatusBar, Style }, shell] = await Promise.all([import('@capacitor/status-bar'), shellPlugin()])
    // Android 15 起 setBackgroundColor 不再生效，改窗口背景。
    const apply = () => {
      const dark = document.documentElement.dataset.theme === 'dark'
      void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {})
      const color = dark ? '#0d0d0d' : '#fafaf9'
      void StatusBar.setBackgroundColor({ color }).catch(() => {})
      void shell?.setBackground({ color }).catch(() => {})
    }
    apply()
    // 系统启动图退出时，安卓会按应用主题重设状态栏图标颜色，盖掉上面的设置；收起启动图后再设一次。
    if (nativePlatform() === 'android') {
      const { SplashScreen } = await import('@capacitor/splash-screen')
      await SplashScreen.hide().catch(() => {})
      apply(); window.setTimeout(apply, 800)
    }
    // iOS 的状态栏留白由外壳负责（ios/App/App/SceneDelegate.swift），不要在这里调 setOverlaysWebView：它会改 WebView 的尺寸。
    new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  }
}

/** 键盘弹出时给 <html> 加 keyboard-open（styles/native.css 收起贴底导航），并把正在输入的框滚进可见区域。 */
async function followKeyboard() {
  if (NATIVE_BUILD) {
    await import('../styles/native.css')
    const opened = keyboardTracker()
    const typing = () => { const el = document.activeElement; return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLElement && el.isContentEditable }
    const update = () => {
      const open = opened({ width: window.innerWidth, height: window.innerHeight }, typing())
      if (open && !document.documentElement.classList.contains('keyboard-open')) requestAnimationFrame(() => document.activeElement?.scrollIntoView({ block: 'nearest' }))
      document.documentElement.classList.toggle('keyboard-open', open)
    }
    update(); window.addEventListener('resize', update)
  }
}

/** /admin* 在应用内暂不开放（N7），路由守卫调用：返回 true 表示拦下，并提示去网页版。 */
export function blockedInApp(path: string): boolean {
  if (!isNative() || !isAdminPath(path)) return false
  message.info('请在网页版使用')
  return true
}

/**
 * main.ts 在创建应用之前调用：先写好 X-Closet-Client（第一个请求就要带），再异步接上状态栏与返回键。
 * 网页环境什么也不做。
 */
export function setupNativeShell(router: Router) {
  if (NATIVE_BUILD && isNative()) {
    setClientHeader(clientHeader())
    void statusBarFollowsTheme().catch(() => {})
    void followKeyboard().catch(() => {})
    void onBackButton(() => { void handleBack(router) }).catch(() => {})
  }
}
