import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createApiUrls } from './src/domain/api-url'
import { versionFromTag } from './src/domain/app-version'
import { legacyWebviewCss } from './scripts/legacy-webview-css'

/** Version shown in Settings: CLOSET_APP_VERSION (CI passes the v* tag), else package.json; commit from CI or git. */
function buildInfo(env: Record<string, string>) {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
  let commit = env.CLOSET_APP_COMMIT || env.GITHUB_SHA || ''
  if (!commit) {
    try { commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() }
    catch { /* Not a git checkout: the version alone is shown. */ }
  }
  return { version: versionFromTag(env.CLOSET_APP_VERSION, pkg.version), commit: commit.slice(0, 12), builtAt: new Date().toISOString() }
}

/**
 * 网页构建与开发（VITE_NATIVE 不为 true）时把 @capacitor/* 解析成空模块：services/native.ts 里的插件加载都在
 * NATIVE_BUILD 为 false 的死分支里，永远不会执行，但 Vite 开发模式的 import 分析仍会解析它们。这样网页版不需要安装
 * Capacitor 依赖，产物里也不会混入插件代码（设计“原生应用：Capacitor 双端设计”N5）。原生构建照常解析真实的包。
 */
/**
 * 扫一扫实验页（server#318）：onnxruntime-web 的 bundle 里写着 new URL("ort-wasm-…wasm", import.meta.url)，
 * 构建时 Vite 会把 28 MB 的运行库复制进产物。页面已自己带进度下载运行库并交给 onnxruntime（env.wasm.wasmBinary），
 * 这个地址用不到；改成本站 /lab-scan/ 下的绝对地址，产物里就不带它（部署了模型的环境由 npm run setup:scan 放好）。
 */
function ortWasmExternal(): Plugin {
  return {
    name: 'closet-ort-wasm-external',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('onnxruntime-web')) return null
      const next = code.replace(/new URL\((["'])(ort-wasm-simd-threaded[a-z.]*\.wasm)\1,\s*import\.meta\.url\)/g, (_m, _q, file) => `new URL("/lab-scan/ort/${file}",self.location.href)`)
      return next === code ? null : { code: next, map: null }
    },
  }
}

function nativeStub(native: boolean): Plugin {
  const stub = '\0capacitor-web-stub'
  return {
    name: 'closet-capacitor-web-stub',
    enforce: 'pre',
    resolveId(id) { return !native && id.startsWith('@capacitor/') ? stub : null },
    load(id) { return id === stub ? 'export {}' : null },
  }
}

/** 原生构建把旧内核缺的接口补在 main.ts 最前面（src/domain/legacy-polyfills.ts）；网页构建不加。 */
function nativeEntry(native: boolean): Plugin {
  return {
    name: 'closet-native-entry',
    enforce: 'pre',
    transform(code, id) { return native && id.split('?')[0].endsWith('/src/main.ts') ? { code: `import './domain/legacy-polyfills'\n${code}`, map: null } : null },
    // 安卓由外壳统一让出状态栏与导航条（Android 15 起内容强制铺满全屏）：去掉 viewport-fit=cover，Capacitor 就给窗口留白。
    // 要在页面第一次显示之前生效，所以写成 head 里的内联脚本；iOS 保持原样。
    transformIndexHtml() {
      return native ? [{ tag: 'script', injectTo: 'head', children: "if(window.Capacitor&&Capacitor.getPlatform()==='android'){var m=document.querySelector('meta[name=viewport]');m.content=m.content.replace(/,?\\s*viewport-fit=cover/,'')}" }] : undefined
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const base = env.VITE_API_BASE_URL || ''
  const proxyTarget = env.CLOSET_API_PROXY_TARGET || 'http://127.0.0.1:8080'
  createApiUrls(base)
  if (env.CLOSET_STANDALONE_BUILD === 'true' && (!base.startsWith('https://') || env.VITE_USE_MOCKS !== 'false')) {
    throw new Error('独立生产构建需要 HTTPS VITE_API_BASE_URL，并关闭 VITE_USE_MOCKS。')
  }
  // 原生应用（npm run build:app，设计“原生应用：Capacitor 双端设计”五.1）：页面来源主机名要与后端同站，见 capacitor.config.ts。
  const native = env.VITE_NATIVE === 'true'
  if (native && !(env.CLOSET_APP_HOSTNAME || '').trim()) {
    throw new Error('原生应用构建需要 CLOSET_APP_HOSTNAME（与后端同一主域的子域，例如 app.yuda.example.com）。')
  }
  const build = buildInfo(env)
  return {
  // 手机里的系统 WebView 可能很旧，原生构建给新 CSS 写法补兜底；网页构建不处理。
  css: native ? { postcss: { plugins: [legacyWebviewCss()] } } : undefined,
  plugins: [vue(), nativeStub(native), nativeEntry(native), ortWasmExternal()],
  define: {
    __APP_VERSION__: JSON.stringify(build.version),
    __APP_COMMIT__: JSON.stringify(build.commit),
    __APP_BUILT_AT__: JSON.stringify(build.builtAt),
    // 显式写成常量，网页构建里 services/native.ts 的插件加载随死代码裁掉（N5）。
    'import.meta.env.VITE_NATIVE': JSON.stringify(native ? 'true' : 'false'),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'vendor'
          if (!id.includes('node_modules')) return
          // Keep realtime/recording optional: closed accounts must not fetch RTC engines on ordinary wardrobe pages.
          if (id.includes('/@xmaxai/')) return 'tryon-sdk'
          if (id.includes('/@decartai/') || id.includes('/livekit-client/') || id.includes('/@livekit/') || id.includes('/jose/') || id.includes('/zod/') || id.includes('/p-retry/')) return 'tryon-premium'
          if (id.includes('/mediabunny/')) return 'tryon-recording'
          if (id.includes('agora-')) return 'tryon-agora'
          if (id.includes('/@volcengine/')) return 'tryon-volc'
          if (id.includes('/trtc-sdk-v5/')) return 'tryon-trtc'
          if (id.includes('/cos-js-sdk-v5/') || id.includes('/fast-xml-parser/') || id.includes('/strnum/')) return 'tryon-storage'
          // ToC 改版 P2：庆祝与弹簧动画只在“今天”页等处用到，单独成块，不进每页都加载的 vendor。
          // 扫一扫实验页（server#318）的识别运行时只在 /lab/scan 动态加载，不进每页都加载的 vendor。
          if (id.includes('/onnxruntime-web/') || id.includes('/onnxruntime-common/')) return 'lab-scan-ort'
          if (id.includes('/canvas-confetti/')) return 'delight-confetti'
          if (/node_modules\/(motion|motion-dom|motion-utils|framer-motion)\//.test(id)) return 'delight-motion'
          if (id.includes('ant-design-vue') || id.includes('@ant-design/icons-vue')) return 'ui-kit'
          // 原生应用的插件只在 build:app 里出现，单独成块；网页构建没有这些模块。
          if (id.includes('/@capacitor/')) return 'native-shell'
          if (id.includes('/vue/') || id.includes('/vue-router/') || id.includes('/pinia/') || id.includes('/@vue/')) return 'vue-vendor'
          return 'vendor'
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: proxyTarget, changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyRequest, request) => {
            // Preserve same-origin development after the proxy changes the Host header.
            const origin = request.headers.origin
            try {
              if (origin && new URL(origin).host === request.headers.host) proxyRequest.setHeader('Origin', new URL(proxyTarget).origin)
            } catch { /* Invalid or opaque origins remain subject to backend CORS checks. */ }
          })
        },
      },
      // 系统分享兜底（穿搭收藏 share_target）：service worker 没接管时，POST 交给服务端 303 跳回 /inspirations；
      // GET 仍由 vite 返回页面。
      '/inspirations/share': {
        target: proxyTarget, changeOrigin: true,
        bypass(request) { return request.method === 'POST' ? undefined : request.url },
      },
    },
  },
  }
})
