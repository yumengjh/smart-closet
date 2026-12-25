# 鱼搭原生应用（iOS / Android）

用 [Capacitor](https://capacitorjs.com/) 把本仓库的前端打包成 iOS 与 Android 应用。前端代码只有一份，网页版行为不变。

设计以 smart-closet-server 的 `docs/design/2026-11-21-原生应用：Capacitor双端设计.md` 为准（决策 N1–N8）。本文只写怎么构建、统一下载依赖后要做的事，以及原生工程里要加的配置。

Android 和 iOS 工程已包含在仓库中；安装依赖后，按下方环境变量构建并同步原生工程。

## 一、它怎么工作

| 事项 | 做法 |
|---|---|
| 网页资源 | `npm run build:app` 构建到 `dist/`，打进安装包（`webDir: 'dist'`），不远程加载 |
| 登录 | 沿用会话 Cookie。页面来源设成与后端同站的子域（`CLOSET_APP_HOSTNAME`），Lax Cookie 才会随 `fetch` 与 `<img>` 发送 |
| 原生能力 | 只经 `src/services/native.ts`：平台判断、保存与分享、触感、返回键和状态栏。其他文件不得 import `@capacitor/*`（`tests/native.test.ts` 守护） |
| 启动画面 | 系统启动图短暂显示鱼搭标识，然后播放网页的「衣柜吐不停」动画；页面就绪即进入应用。 |
| 版本门槛 | 每个请求带 `X-Closet-Client: ios/1.4.0`（或 `android/…`，版本取构建时的 `__APP_VERSION__`），统一由 `src/services/clientFetch.ts` 加上。服务端设置 `CLOSET_APP_MIN_VERSION` 后，低于它的应用收到 426 `APP_UPDATE_REQUIRED`，界面弹一次“鱼搭有新版本” |
| 应用内不开放 | 收费购买与兑换入口（余额、次数照常显示）、`/admin`（提示“请在网页版使用”）、在其他设备登录、安装到桌面与 Service Worker |
| 保存图片 | 读出图片后写进系统缓存目录，交给系统分享面板，用户在那里选“存储图像”。暂不引入相册插件 |
| `CapacitorHttp` | **必须保持关闭**：开启后 `fetch` 被换成原生请求，`src/agent/sse.ts` 的流式读取会失效，助手回复要等整段结束才出现 |

网页构建（`VITE_NATIVE` 不为 `true`）里 `native.ts` 的插件加载随死代码裁掉，不生成 Capacitor 的代码块。

## 二、构建

需要的环境变量：

| 变量 | 例子 | 说明 |
|---|---|---|
| `VITE_API_BASE_URL` | `https://yuda.example.com` | 后端地址，必须是 HTTPS（沿用 `build:standalone` 的校验） |
| `CLOSET_APP_HOSTNAME` | `app.yuda.example.com` | 与后端同一注册域的子域，只作页面来源标识，不需要解析。`vite build` 与 `capacitor.config.ts` 缺它都会报错 |
| `CLOSET_APP_VERSION` | `v1.4.0` | 可选。应用版本，同时用于 `X-Closet-Client`；不设时取 `package.json` 的 `version` |

```bash
export VITE_API_BASE_URL=https://yuda-server.yumg.cn
export CLOSET_APP_HOSTNAME=app.yuda-server.yumg.cn
pnpm run cap:sync      # = pnpm run build:app && cap sync
pnpm run cap:ios       # 用 Xcode 打开 ios/
pnpm run cap:android   # 用 Android Studio 打开 android/
```

后端的 `CLOSET_CORS_ALLOWED_ORIGINS` 要加入两个来源（服务端设计 4.2）：

- `https://app.yuda-server.yumg.cn`（Android）
- `capacitor://app.yuda-server.yumg.cn`（iOS）

## 三、准备与验证

安装依赖并准备 Xcode 与 Android SDK。构建同步后，运行类型检查和相关测试，再按第六节做真机验证。网页版构建产物不应包含 `native-shell` 代码块。

2026-12-14 的前后端试合并、构建和模拟器结果见[原生应用试合并记录](validation/2026-12-14-native-integration.md)。隔离 HTTPS 环境已验证 iOS 模拟器登录、重启保持会话及进入衣柜；真机验收仍待进行。

## 四、iOS：Info.plist

权限说明（文案以代码实际用到的为准）：

| 键 | 文案 |
|---|---|
| `NSCameraUsageDescription` | 拍衣服、镜头试穿时需要使用相机。 |
| `NSPhotoLibraryUsageDescription` | 从相册选择衣服照片。 |
| `NSPhotoLibraryAddUsageDescription` | 把做好的图片存到相册。 |
| `NSMicrophoneUsageDescription` | 镜头试穿录像时录下声音需要使用麦克风。（`TryOnPage.vue` 录像时会申请麦克风，所以需要填写） |

App-Bound Domains：`capacitor.config.ts` 开启了 `ios.limitsNavigationsToAppBoundDomains`，`Info.plist` 必须列出后端域名，WKWebView 才会为它保存并发送 Cookie（最多 10 个）：

```xml
<key>WKAppBoundDomains</key>
<array>
  <string>yuda-server.yumg.cn</string>
</array>
```

当前 `Info.plist` 固定列出 `yuda-server.yumg.cn`，而构建变量允许配置其他 HTTPS 后端域。更换后端时需同步或校验 App-Bound Domains，并验证 iOS Cookie 与会话。

真机上第 1、2 项验证（登录保持、图片显示）不通过时，先试服务端设计 4.2 第 3 点的 `SameSite=None` 开关，仍不通过就转方案 B（令牌加签名图片地址）。

### 网页区域与键盘

`SceneDelegate.swift` 里的 `ShellViewController` 决定网页占哪一块：状态栏下方到屏幕底，键盘弹出时收到键盘上方；状态栏底色跟随 `theme-color`。不要再调用 `StatusBar.setOverlaysWebView`：它会在运行中改 WebView 的尺寸，网页以为的高度与实际对不上，底部导航会跟着滚动，助手窗口下面露出空白。应用里的助手窗口直接贴底，不按 `visualViewport` 算高度。

2026-12-23 在 iOS 26.5 模拟器验证：键盘附件条弹出与收起、切后台再回来、滚动、开关助手，高度前后一致。模拟器没有弹出完整键盘，也没有复现出 iOS 26.0.1 真机上的现象，以真机验收为准。2026-12-25 用户在 iPhone 13 Pro（iOS 26.0.1）上确认底部导航与助手窗口显示正常；第六节其余项目没有逐项记录结果。

### 图标与启动图

图标和启动图由 `scripts/ios-art.swift` 用 `public/yuda-logo.png` 生成，换 logo 后在 Mac 上执行 `swift scripts/ios-art.swift "$PWD"`。图标不能带透明通道。

### 装到自己的 iPhone

签名要在 Mac 自己的终端或 Xcode 里做，ssh 会话里钥匙串是锁着的，会报 `errSecInternalComponent`。本机现在的签名描述文件 7 天到期，到期后重新构建安装。版本号在构建时用 `MARKETING_VERSION`、`CURRENT_PROJECT_VERSION` 传入。从别的应用分享图片到鱼搭，iOS 还没有做。

## 五、Android：AndroidManifest.xml

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<!-- 镜头试穿录像会申请麦克风（TryOnPage.vue） -->
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
<!-- 断网提示：没有它 WebView 不会报告断网 -->
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
```

图片读取走系统选择器（隐藏的 file input），不申请存储权限。摄像头与麦克风的运行时权限由 Capacitor 的 WebView 处理 `getUserMedia` 时申请。

### 构建与版本

- `CLOSET_APP_VERSION=v1.4.0` 同时决定网页里显示的版本和安装包的 `versionName`；`versionCode` 由 x.y.z 换算（1004000）。
- 构建工具固定在 `android/variables.gradle` 的 `buildToolsVersion`（36.0.0）。`cap sync android` 后在 `android/` 里执行 `gradle :app:assembleDebug`（Gradle 8.14.3，JDK 21）。

### 旧版系统 WebView

安卓的 WebView 不一定跟着更新，MuMu 模拟器是 Chrome 95。以下处理只在 `VITE_NATIVE=true` 时生效：

- `scripts/legacy-webview-css.ts`：样式表里的 `dvh`、`color-mix` 先写兜底值，原值放进 `@supports`；模板里的 `dvh` 高度用 `src/domain/screen-height.ts`；
- `src/domain/legacy-polyfills.ts`：补 `structuredClone`、`AbortSignal.timeout`、`findLast`。

### 状态栏与导航条

Android 15 起内容强制铺满全屏。原生构建在安卓上去掉 `viewport-fit=cover`，由 Capacitor 给窗口留白，留白的底色由 `ShellPlugin.java` 跟随深浅主题。启动图退出时系统会重设状态栏图标颜色，`native.ts` 在收起启动图后再设一次。

### 网络与键盘

- `src/shell/ConnectionGate.vue`：打开应用时服务器没有回答，显示“连不上鱼搭”，不当成没登录；使用中断网，顶部提示“没有网络”。依赖 `ACCESS_NETWORK_STATE` 权限，没有它 WebView 不会报告断网。
- 页面要在恢复后自动重试，用 `src/shell/useReconnect.ts`。
- 键盘弹出时 `<html>` 带 `keyboard-open`，`src/styles/native.css` 收起贴底导航。
- 录像要声音时，Capacitor 会同时申请 `RECORD_AUDIO` 与 `MODIFY_AUDIO_SETTINGS`，两项都要声明。
- 应用隔天回到前台，“今天”页会重新加载。

### 从别的应用分享图片

`SharedImages.java` 只收 `content://` 图片，最多 9 张、每张不超过 30 MB，复制到缓存后由 `src/shell/useIncomingShare.ts` 放进与网页版相同的收件箱，再打开穿搭收藏上传。没登录时留到登录后。用 adb 直接发分享会因为没有相册授权而收不到图，测试要从照片应用里分享。

### 返回键

自制弹层要登记到 `native.ts` 的 `OVERLAYS`；批量选择、镜头面板这类不是弹层的状态用 `src/shell/useBackLayer.ts`。

顺序：先关闭打开的弹层或抽屉，再收起登记的状态，然后路由后退；在“今天、衣柜、试穿、我的”和登录页退到后台（`src/domain/native-routes.ts`），没有历史记录时回到账号设置的首页。

## 六、真机验证清单（用户点测）

1. 登录，杀进程后重开，仍是登录状态；
2. 衣柜图片能显示；
3. 拍照、相册上传；
4. 助手流式回复（逐字出现，而不是整段一次出现）；
5. 镜头试穿；
6. 保存图片、分享（上身图、作品、穿搭画板导出、试穿拍摄记录）；
7. Android 返回键；
8. 服务端设置 `CLOSET_APP_MIN_VERSION` 高于应用版本后，出现“鱼搭有新版本”提示，且只弹一次；
9. “我的”里没有安装到桌面、在其他设备登录、管理后台；“次数与点数”与会员页能看到余额，但没有购买与兑换码入口；
10. 深色主题下状态栏文字是浅色；
11. 断网打开应用显示“连不上鱼搭”，恢复后自动继续且仍是登录状态；
12. 键盘弹出时，正在输入的框完整露出，底部导航收起；
13. 从相册分享图片到鱼搭，图片存进穿搭收藏；没登录时，登录后继续；
14. 对镜试衣录像有声音；
15. 应用放到后台过夜，再打开时“今天”是当天的搭配。
