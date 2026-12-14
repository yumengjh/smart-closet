import type { CapacitorConfig } from '@capacitor/cli'

// 鱼搭原生应用（iOS / Android）的壳配置。设计：smart-closet-server 的
// docs/design/2026-11-21-原生应用：Capacitor双端设计.md（第四节登录、第五节前端），构建与上架步骤见 docs/native-app.md。

/**
 * 应用页面的来源主机名，取与后端同一注册域的子域（后端 yuda.example.com → app.yuda.example.com），只作标识、不需要解析。
 * 这样 WebView 认为页面与后端同站，SameSite=Lax 的会话 Cookie 会随 fetch 与 <img> 一起发送（N2）。
 * 未设置时直接报错：退回 localhost 会让登录 Cookie 变成第三方 Cookie，登录看似成功却拿不到数据。
 */
const hostname = (process.env.CLOSET_APP_HOSTNAME || '').trim()
if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(hostname)) {
  throw new Error('请设置 CLOSET_APP_HOSTNAME（与后端同一主域的子域，例如 app.yuda.example.com），原生应用需要它与后端同站。')
}

const config: CapacitorConfig = {
  appId: 'com.smartcloset.yuda',
  appName: '鱼搭',
  // 网页资源打进安装包（N3），由 npm run build:app 生成；不用 server.url 远程加载。
  webDir: 'dist',
  server: {
    hostname,
    // Android 页面来源是 https://<hostname>；iOS 的 WKWebView 不允许接管 https，来源是 capacitor://<hostname>。
    androidScheme: 'https',
  },
  ios: {
    // 配合 Info.plist 的 WKAppBoundDomains（列出后端域名），WKWebView 才为这些域保存并发送 Cookie。
    limitsNavigationsToAppBoundDomains: true,
  },
  plugins: {
    CapacitorCookies: { enabled: true },
    // 必须保持关闭：开启后 fetch 会被换成原生请求，src/agent/sse.ts 用 response.body.getReader() 读取的助手流式回复会失效
    // （整段等到结束才返回）。tests/native.test.ts 守护这一项。
    CapacitorHttp: { enabled: false },
    // 短暂展示系统启动页，然后交给网页的衣柜动画。
    SplashScreen: { launchAutoHide: true, launchShowDuration: 500, androidSplashResourceName: 'yuda_splash', androidScaleType: 'CENTER_INSIDE', backgroundColor: '#fafaf9' },
  },
}

export default config
