# 原生应用前后端试合并记录

日期：2026-12-14。依据事项「试合并移动端前后端改动并验证运行」的工作记录、审阅附件及前端验证报告整理。以下结果针对试合并快照，不代表已经发布或完成真机验收。

## 分支与范围

- 前端：以 main `23461917b602f6cbb37375f1b8be033d70a0cd73` 为基线，合入移动端源提交 `897c34bb74983cfc3a4dadbff7d6c8e390584a28`，得到试合并提交 `344cae82477facb7ea450f35a414387be39a867b`，工作树处于 detached HEAD。纳入已有 detached 工作树的原生实现、修订及 iOS/Android 工程；源工作树未提交的 Android HTTP scheme 改动与现有方案冲突，未纳入。
- 后端：以 main `929f3436b2ec87376f67d7b1f096dda3b440161e` 为基线，纳入 `feat/native-app` 的 `c838d634` 和 cowrie 工作树中两项相关部署配置，得到本地分支 `integration/native-backend` 的 `69ade292aaa712be46ba5e465740b25a48aed62a`。最后的部署配置提交修改 `.env.example` 和 `compose.yaml`。
- 试合并时没有推送、合入主线或创建 PR。2026-12-14 只读查询 `origin`：前端仅有可见的 `main`，仍指向上述基线；后端可见的 `main` 仍指向上述基线，另有 dependabot 分支，其唯一父提交是后端基线。两个集成提交均不在这些可见分支历史中，远端没有后端 `integration/native-backend` 分支；查询成功，但不排除其他远端或不可见引用。

## 构建与测试

- 前端 `npm ci` 成功；`VITE_API_BASE_URL=https://yuda-server.yumg.cn CLOSET_APP_HOSTNAME=app.yuda-server.yumg.cn npm run cap:sync` 成功；`node --experimental-strip-types --test tests/native.test.ts` 通过 12/12。
- 前端 `xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination 'platform=iOS Simulator,id=E30F77D2-04BC-420F-9F6D-A8280CCA1A47' -derivedDataPath /tmp/yuda-mobile-derived CODE_SIGNING_ALLOWED=NO build` 成功。HTTPS 配置的安装包在 iPhone 17 Pro、iOS 26.5 模拟器安装并启动至登录页。
- 后端 `mvn -DskipTests package` 成功；`mvn -Dtest=AppClientGateTest,ClosetCorsPropertiesTest,ClosetCorsApiTest test` 通过 14/14。隔离服务的 `/api/health` 返回 UP，`capacitor://app.yuda.local` 的 CORS 预检通过。

## 审阅

- 两端 OpenCodeReview 原生模型审阅均因没有有效 LLM endpoint 失败，没有原生模型审阅报告。随后按 CLI 的 delegate preview 与规则由 worker 审阅，不等同于原生模型审阅。
- 后端 delegate 选中并审阅 5 个生产文件，排除 3 个测试文件、设计文档和 `.env.example`，未发现可确认的问题。
- 前端 delegate 选中并审阅 70 个文件、排除 58 个。关联上下文中的 `ios/App/App/Info.plist` 固定生产域的 App-Bound Domains，而构建允许配置其他 HTTPS 后端域；切换后端时 iOS Cookie 与会话行为无法保证，需同步或校验域名。该 plist 本身被 CLI 排除，是审阅关联上下文时发现的问题。

## 模拟器联调与限制

- HTTPS 安装包只验证到登录页；截图显示顶部品牌区与 iOS 状态栏时间重叠。
- 另用仅修改临时模拟器包的隔离 HTTP 调试环境，页面来源为 `capacitor://app.yuda.local`。模拟器请求 `/api/public/creations/showcases` 返回 200，请求无 Cookie。此结果属于隔离调试包，不能证明 HTTPS 安装包的 Cookie 行为，也不是生产配置指导。
- 后端独立对照中，`/api/auth/csrf` 返回 200 并下发 Cookie；携正确 XSRF Cookie 与 token 时请求进入账号验证并返回 401，缺失时返回 403。这些对照不代表模拟器登录成功。
- 后续在同站隔离 HTTPS 域复验：App 使用 `capacitor://app.127.0.0.1.nip.io`，后端使用 `https://api.127.0.0.1.nip.io:18443`，域名解析到本机；测试 CA 仅安装到指定模拟器，App-Bound Domains 在临时测试包中匹配测试后端。保留 HTTPS、CSRF、Cookie 和原生配置，使用隔离数据库中的合成账号。
- XCTest 在真实 App 表单登录成功：代理记录登录 POST 同时携带 Cookie 与 CSRF token，返回 200；终止并重新启动 App 后进入衣柜，衣柜请求携带 Cookie 并返回 200。修复 iOS 状态栏与内容重叠后，登录页及衣柜页模拟器截图显示内容位于状态栏下方；`tests/native.test.ts` 12/12 通过，原生前端构建和模拟器 Xcode 构建通过。
- 这次验证使用测试域和隔离后端，不代表生产域已登录或真机验收完成。`localhost` 测试组合的跨站 Cookie 行为与同站域不同，不能用它判断正式域会话。
