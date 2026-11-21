# 鱼搭原生应用（iOS / Android）

用 [Capacitor](https://capacitorjs.com/) 把本仓库的前端打包成 iOS 与 Android 应用。前端代码只有一份，网页版行为不变。

设计以 smart-closet-server 的 `docs/design/2026-11-21-原生应用：Capacitor双端设计.md` 为准（决策 N1–N8）。本文只写怎么构建、统一下载依赖后要做的事，以及原生工程里要加的配置。

> 现状（2026-11-21）：代码已写好，依赖未安装，`ios/`、`android/` 尚未生成。`package.json` 已列出 `@capacitor/*`，但 `package-lock.json` / `pnpm-lock.yaml` 还没更新，所以在统一下载之前 `npm ci` 与 `vue-tsc -b`（含 `build:server`）都会因缺少 `@capacitor/*` 报错。

## 一、它怎么工作

| 事项 | 做法 |
|---|---|
| 网页资源 | `npm run build:app` 构建到 `dist/`，打进安装包（`webDir: 'dist'`），不远程加载 |
| 登录 | 沿用会话 Cookie。页面来源设成与后端同站的子域（`CLOSET_APP_HOSTNAME`），Lax Cookie 才会随 `fetch` 与 `<img>` 发送 |
| 原生能力 | 只经 `src/services/native.ts`：平台判断、保存与分享、触感、返回键、状态栏、启动图。其他文件不得 import `@capacitor/*`（`tests/native.test.ts` 守护） |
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
export VITE_API_BASE_URL=https://yuda.example.com
export CLOSET_APP_HOSTNAME=app.yuda.example.com
npm run cap:sync      # = npm run build:app && cap sync
npm run cap:ios       # 用 Xcode 打开 ios/
npm run cap:android   # 用 Android Studio 打开 android/
```

后端的 `CLOSET_CORS_ALLOWED_ORIGINS` 要加入两个来源（服务端设计 4.2）：

- `https://app.yuda.example.com`（Android）
- `capacitor://app.yuda.example.com`（iOS）

## 三、统一下载时要做的事

按 Mac 上的重任务约定，开始前先确认。

1. 安装依赖，确认当前稳定大版本（`package.json` 先写的是 `^8.0.0`），并更新 `package-lock.json` 与 `pnpm-lock.yaml`：
   - `@capacitor/core`、`@capacitor/ios`、`@capacitor/android`、`@capacitor/app`、`@capacitor/filesystem`、`@capacitor/share`、`@capacitor/haptics`、`@capacitor/status-bar`、`@capacitor/splash-screen`；
   - 开发依赖 `@capacitor/cli`。
2. 新依赖的许可证放进 `public/licenses`，并登记 `THIRD-PARTY-NOTICES.md`。
3. `npx cap add ios`、`npx cap add android`，按第四、五节写入 `Info.plist` 与 `AndroidManifest.xml`，然后提交原生工程（构建产物已在 `.gitignore` 中忽略）。
4. 准备 Xcode 与 Android SDK（体积大）。
5. 跑 `npm run typecheck`、`npm test` 与后端相关测试（`ClosetCorsPropertiesTest`、`ClosetCorsApiTest`、`AppClientGateTest`），再按第六节做真机验证。
6. 确认网页版 `npm run build:server` 的产物里没有 `native-shell` 代码块，行为与改动前一致。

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
  <string>yuda.example.com</string>
</array>
```

真机上第 1、2 项验证（登录保持、图片显示）不通过时，先试服务端设计 4.2 第 3 点的 `SameSite=None` 开关，仍不通过就转方案 B（令牌加签名图片地址）。

## 五、Android：AndroidManifest.xml

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<!-- 镜头试穿录像会申请麦克风（TryOnPage.vue） -->
<uses-permission android:name="android.permission.RECORD_AUDIO" />
```

图片读取走系统选择器（隐藏的 file input），不申请存储权限。摄像头与麦克风的运行时权限由 Capacitor 的 WebView 处理 `getUserMedia` 时申请。

返回键：先关闭打开的弹层或抽屉，再路由后退；在“今天、衣柜、试穿、我的”和登录页退到后台（`src/domain/native-routes.ts`）。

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
10. 深色主题下状态栏文字是浅色。
