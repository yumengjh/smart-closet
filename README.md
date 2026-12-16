<div align="center">

# 鱼搭 · 数字衣柜（用户端）

本仓库是鱼搭数字衣柜的**用户端**，用 Vue 3 和 Ant Design Vue 提供手机与桌面界面。拍照入柜、衣柜、搜索、搭配和试穿通过 Spring Boot 业务后端的 API 运行。LangGraph 助手运行时随业务后端部署。独立管理前端经管理后端以 HMAC 签名访问 `/api/manage/v1`，管理集成默认关闭。

![Vue](https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Ant Design Vue](https://img.shields.io/badge/Ant_Design_Vue-4-1677FF?logo=antdesign&logoColor=white)
![Konva](https://img.shields.io/badge/Konva-画板-0D83CD)
![License](https://img.shields.io/badge/license-源码仅供评审_·_非开源-red)

[快速开始](#快速开始) · [功能](#功能) · [构建与发布](#构建与发布) · [相关仓库](#相关仓库) · [后端仓库（评审副本）](https://github.com/yumengjh/smart-closet-server-review) · [界面流程说明](docs/INTERACTION.md)

<img src="docs/readme/today-outfits.jpg" alt="鱼搭搭配界面" width="88%">

</div>

---

> ### 评审许可
>
> 鱼搭是独立开发、计划商业化运营的 SaaS 产品。仓库开放，**只是为了让竞赛评委核验项目的真实性与 AI 协同开发过程**。
>
> | 允许（仅限评审人员） | 禁止（未经书面授权） |
> |:--|:--|
> | 阅读源码、文档与提交历史；在自己的设备上临时克隆、构建、运行和测试，用于核验与评分 | **复制、转发、Fork、镜像、公开发布；修改或二次开发；商业或生产使用；用于训练 AI 模型；提取规则、数据与设计做相似产品** |
>
> 完整条款见 [LICENSE](LICENSE)。需要其他用途，请先取得权利人书面授权。

本地联调需要完整后端，建议将两个仓库检出到相邻目录。 [后端评审文档](https://github.com/yumengjh/smart-closet-server-review)

```text
project/
├── smart-closet          # 本仓库（用户端）
└── smart-closet-server   # 后端
```

独立运行前端的测试与构建不要求后端目录存在。

## 功能

底部导航为「今天 / 衣柜 / ＋ / 试穿 / 我的」。

| 入口 | 能做什么 |
| --- | --- |
| 今天 | 看封面搭配与推荐理由，左滑换一套，右滑记录今天穿了这套。可按场合选搭配，也可只换一件 |
| 衣柜 | 在衣架和平铺视图浏览已拥有与种草衣物，可查相似款、用文字或图片搜索。也可查看已保存搭配、穿搭收藏与回收站。收藏支持拆解与整套收下 |
| ＋ | 拍照、上传图片、选常见单品或保存穿搭截图。在「整理中」看进度，在「等你确认」核对资料，必要时「再认一次」，完成后收进衣柜 |
| 试穿 | 「做张图」从已保存搭配生成上身图，也提供创作效果，结果在「我的图」。镜头试穿按站点配置开放标准或高质量，支持衣柜衣物、临时商品图与精选整套 |
| 我的 | 管理账号、设备会话、界面偏好、意见反馈和新手指引。衣柜视图和登录后的起始页可按账号设置 |

电脑上的「问鱼搭」在底部导航胶囊最右侧，也可按 `⌘K` 或 `Ctrl+K`。手机入口在顶栏右侧。电脑默认从页面下方居中展开，可切换右侧覆盖、右侧停靠或自由窗口。搭配编辑使用 Konva 多画板，支持图层、变换和保存。应用用 Vite 构建、TypeScript 编写，Pinia 管理界面状态。

## 界面一览

<table>
<tr>
<td width="50%"><img src="docs/readme/quick-intake.jpg" alt="快速入柜"><br><sub><b>快速入柜</b></sub></td>
<td width="50%"><img src="docs/readme/wardrobe.jpg" alt="我的衣柜"><br><sub><b>我的衣柜</b></sub></td>
</tr>
<tr>
<td><img src="docs/readme/rec-explain.jpg" alt="推荐依据"><br><sub><b>推荐有依据</b></sub></td>
<td><img src="docs/readme/workspace.jpg" alt="多画板搭配"><br><sub><b>多画板搭配</b></sub></td>
</tr>
<tr>
<td><img src="docs/readme/assistant.jpg" alt="全局助手"><br><sub><b>全局助手</b></sub></td>
<td><img src="docs/readme/mobile.jpg" alt="手机端"><br><sub><b>手机端</b></sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/readme/ootd.jpg" alt="上身图示例"><br><sub><b>上身图</b>：用不同的形象预览已保存搭配</sub></td>
</tr>
</table>

## 快速开始

需要 Node.js 22+，CI 使用 Node.js 24。先启动业务后端，再启动开发服务器。 [后端本地运行说明](https://github.com/yumengjh/smart-closet-server-review#源码运行开发)

```sh
npm ci
npm run dev
```

Vite 默认把 `/api` 代理到 `127.0.0.1:8080`。登录后上传照片即可：

```mermaid
flowchart LR
    A[上传照片] --> B[服务端排队 / 识别 / 本地处理]
    B --> C[查看原图与结果]
    C --> D[选择展示图并核对信息]
    D --> E[确认入柜]
```

- 进度、模型调用和步骤耗时来自服务端；没有结果图时显示明确的等待状态。
- 只识别模式保留原图；AI 失败时保留照片，允许填写信息入柜；问题照片要求重新上传。
- 任务终态停止轮询，查询失败退避；刷新页面读取已提交任务，**不自动重试付费请求**。
- 首次登录先进入“设置新密码”；遇到 `401` 回到登录，`403 PASSWORD_CHANGE_REQUIRED` 回到密码设置。
- 首次打开或刷新时，启动动画会播放到登录页或目标页面挂载，随后立即淡出。只有启动资源或初始路由明确加载失败时才会显示重新加载入口。

<details>
<summary>界面演示模式（无需后端）</summary>

只有显式设置 `VITE_USE_MOCKS=true npm run dev` 才会使用浏览器示例数据。演示模式全程标注，禁止提交与重试 AI，不用定时器伪造完成状态或识别值。正常运行无需设置此变量。

</details>

## 构建与发布

| 命令 | 用途 |
|:--|:--|
| `npm run dev` | 开发服务器，代理 `/api` 到后端 |
| `npm run build:server` | 构建并发布到相邻后端的 `src/main/resources/static/`，由 Spring Boot 同源提供 |
| `npm run build:standalone` | 独立静态站点，API 地址由 `VITE_API_BASE_URL` 指定 |
| `npm run typecheck` | `vue-tsc` 类型检查 |
| `npm test` | 单元测试（Node 内置测试运行器） |
| `npm run deploy:local` | 本机一键构建并重启后端 |
| `npm run setup:pose` | 下载实时试穿取景检查用的 MediaPipe 姿态模型与运行库到 `public/tryon-pose/` 并做 SHA256 校验；三个构建命令会自动先执行，资源不进 Git |
| `npm run setup:scan` | 按 `scripts/scan-assets.json` 准备扫一扫（实验）的识别运行库、衣物识别模型与手势模型到 `public/lab-scan/`，校验 SHA256，优先复制本机已有的副本；不挂在构建上，资源不进 Git |

**同源发布**（本机或局域网使用）：

```sh
npm run build:server
cd ../smart-closet-server && mvn spring-boot:run
```

后端 `static/assets/` 是被忽略的构建产物，干净检出必须先执行此构建再打包后端。`build:server` 固定以 `VITE_USE_MOCKS=false` 构建。局域网访问时给后端设置 `SERVER_ADDRESS=0.0.0.0`。

**独立部署**（前端静态站点 + 后端分开）：复制 `.env.example` 为 `.env.production.local`，填写公开的 `VITE_API_BASE_URL`，执行 `npm run build:standalone`，把 `dist/` 交给任意静态服务器；后端需配置 `CLOSET_CORS_ALLOWED_ORIGINS` 与 `CLOSET_COOKIE_SECURE`。详见[前后端独立部署](https://github.com/yumengjh/smart-closet-server-review/blob/main/docs/operations/independent-deployment.md)。

推送 `v*` 标签时，持续集成会发布静态站点。

### 版本号

「我的」底部显示用户端构建版本与提交号。标签发布用标签版本，其他构建用 `package.json` 的版本。提交号来自 `GITHUB_SHA` 或本地 Git，也可显式提供 `CLOSET_APP_VERSION`、`CLOSET_APP_COMMIT`。

业务后端的公开 `/api/health` 用于判断连通性。运行版本和提交号在管理平台运行监控查看，对应签名接口 `GET /api/manage/v1/ops/status`。

## 目录

```text
src/
  views/          页面：登录、衣柜、录入、详情、任务、搭配、我的……
  wardrobe/       衣柜列表、筛选、翻页
  recommend/      今天穿什么、推荐卡片与依据
  outfit/         画板（Konva）、画板切换与保存
  agent/          全局助手面板与命令执行回执
  ootd/           形象、动作与上身图
  tryon/          实时试穿：相机、SDK 适配、录像、舞台布局、姿态检查
  presets/        预设衣物库
  similar/        相似衣物与以图搜图
  notifications/  处理中心与提醒
  services/       API 封装、行为统计与音效
  stores/         Pinia 状态
  domain/         与服务端对应的领域逻辑（角色分类、图片规则等）
  shell/          主布局、底部胶囊导航、添加菜单、新手指引
  theme/ styles/  主题与全局样式
tests/            单元测试
docs/             界面流程、界面设计与评审记录
```

## 测试与持续集成

```sh
npm run typecheck
npm test
npm run build
```

日常检查与版本部署由 [GitHub Actions](.github/workflows/frontend.yml) 处理。`main` 推送、PR、版本标签或手动触发可执行依赖审计、测试、类型检查和真实 API 构建。通过检查的 `v*` 标签发布静态站点，经 rsync 增量同步、刷新 CDN 并回查线上。发版标签打在不含 `[skip ci]` 的提交上。

扫一扫（实验，server#318）的识别模型与运行库约 46 MB，不随网页上传：部署时由主机按 `scripts/scan-assets.json` 自己下载到站点的 `lab-scan/`（校验 SHA256，已有即跳过），两次同步都排除这个目录。本机用 `npm run setup:scan` 准备同一批文件。

`Deploy frontend` 保留手动入口，`validate_only=true` 只检查部署配置。CircleCI 保留手动备用流程，Semaphore 的自动检查和部署保持停用。同一版本使用一条部署链路。

后端回归在 `smart-closet-server` 执行 `mvn test`。

## 开发约定

- 所有可见交互控件统一使用 **Ant Design Vue**，不混用原生 select、checkbox、textarea、浏览器 prompt / confirm；完整约定见 [AGENTS.md](AGENTS.md)。
- 行为统计统一经 `src/services/analytics.ts` 向业务后端发送 `POST /api/t`。浏览器不加载第三方统计脚本，后端按事件契约校验后转发。
- 音效走 `src/services/sound.ts` 并尊重开关；动效尊重 `prefers-reduced-motion`。
- 改界面先改本仓库源码，再用 `npm run build:server` 发布，不手工改后端的构建产物。

## 相关仓库

| 仓库 | 内容 | 可见性 |
|---|---|---|
| [smart-closet](https://github.com/yumengjh/smart-closet) | 用户端（本仓库）：Vue 3 + Ant Design Vue | 公开（评审许可） |
| [smart-closet-server-review](https://github.com/yumengjh/smart-closet-server-review) | 后端评审裁剪副本，供查阅文档与接口 | 公开（评审许可） |
| smart-closet-server | 完整后端 | 私有 |
| [smart-closet-mp](https://github.com/yumengjh/smart-closet-mp) | 微信小程序（uni-app） | 公开（评审许可） |
| [smart-closet-admin](https://github.com/yumengjh/smart-closet-admin) | 管理平台前端（Vue 3 + Element Plus） | 公开 |
| [smart-closet-admin-server](https://github.com/yumengjh/smart-closet-admin-server) | 管理平台后端（Spring Boot） | 公开 |
| [yuda-website](https://github.com/yumengjh/yuda-website) | 产品官网 | 公开 |
| [smart-closet-promo](https://github.com/yumengjh/smart-closet-promo) | 演示视频（Remotion） | 公开 |

## 更多文档

- [页面流程与状态说明](docs/INTERACTION.md)
- [后端运行与接口文档](https://github.com/yumengjh/smart-closet-server-review/blob/main/docs/reference/closet-product.md)

## 许可

本仓库采用[鱼搭源码可见评审许可](LICENSE)：**源码仅供竞赛评审人员核验之用，不是开源软件**。未经权利人书面授权，不得复制、转发、公开发布、Fork、修改、二次开发、商业使用，或将其用于训练 AI 模型。第三方组件与预训练模型遵循各自原有的许可证。
