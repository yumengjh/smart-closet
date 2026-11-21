# 前端实现约定

- 所有可见交互控件统一使用 Ant Design Vue：按钮、输入、选择、勾选、弹层、提示、确认、上传入口等。禁止混用原生 select、checkbox、textarea、浏览器 prompt/confirm。定制样式也以组件库为基础；隐藏文件输入及画布底层机制可以保留。
- 沿用产品现有主题、间距与音效服务；不要为单个功能引入另一套控件风格。
- 深浅主题开关使用 Ant Design Vue 控件，沿用产品语义色；默认浅色，保存在当前浏览器。主题只改变界面配色，不改变穿搭画板导出图。
- 导航是底部悬浮胶囊（src/shell/dock.css，所有宽度共用），没有侧栏：今天 / 衣柜 / ＋ / 试穿 / 我的。视觉是常规 ToC：中性灰白底、黑字、黑色主按钮，蓝色只做少量强调，颜色主要来自衣服本身；按钮是小圆角矩形、无阴影，不做彩色大圆钮和衬线刊头（style.css 与 src/theme/tokens.ts 同步，文字对比度 ≥ 4.5:1）。改界面后用 docs/redesign-concepts/shots/shoot.mjs（本地、git 忽略）截图自查。依据 smart-closet-server 的 docs/design/2026-11-11-ToC改版（二）：今日封面方向与实现设计.md。
- 全局助手从“问鱼搭”唤起：电脑在底部胶囊最右侧（#assistant-dock-slot，窗口从它展开），手机在顶栏右侧（#assistant-top-slot），⌘K / Ctrl K 同样可用；默认在下方居中展开，不改变主布局；用户可切换为覆盖右侧、挤开页面的右侧停靠或可拖动的自由窗口，宽度可拖动调整。
- 聊天列表应占面板主要高度。推荐组合在聊天中紧凑显示，详细预览与操作放入 Ant Design Vue 大模态框。
- 音效使用 src/services/sound.ts，尊重已有开关；动效尊重 prefers-reduced-motion。
- 种草（smart-closet-server#197）：衣物状态 WANTED 表示网上看中、还没买。显示名一律用 src/wardrobe/wanted.ts 的 wantedLabel（用户可在界面偏好自定义），不要写死“种草”；件数、色谱只算已拥有；快速入柜的“我有这件 / 种草”切换默认“我有这件”且不跨次记忆。快速入柜页按清新改版保持少字、大留白，说明放进“？”提示，记录用图片网格与“⋯”菜单。
- ToC 改版（smart-closet-server#243）：面向年轻用户，界面少字、一屏一个主操作，说明放进“？”或去掉，不写流程用语和工程用语（词表见（一）第五节）。“试穿”（/try，src/views/TryHubPage.vue）是“做张图 / 镜头试穿”：做张图是 src/components/try/TryMaker.vue 的分步流程，上身图是 src/creation/steps.ts 里内置的第一张效果（只从已保存搭配选，选择与生成在 src/ootd/useOotdStudio.ts），结果统一在 /try/album“我的图”（src/views/TryAlbumPage.vue），旧地址跳转见 src/try/routes.ts（server#271）。“今天”页（src/views/TodayPage.vue、src/today/）全程零模型调用：左滑换一套不发任何推荐反馈，右滑等同“今天穿了这套”写穿着记录；纯逻辑放 src/today/deck.ts 并有单测。
- 情绪效果（src/services/celebrate.ts：canvas-confetti 按需加载、motion 弹簧动画）只在真实完成时触发（穿上、首次看到搭配、到账或开通、上身图做好），同一动作只庆祝一次；遵守 prefers-reduced-motion 与音效开关，不替代状态说明。新增第三方依赖要把许可证放进 public/licenses 并登记 THIRD-PARTY-NOTICES.md。
- “我的”（src/views/SettingsPage.vue）是分组的单行列表 + 子页面：手机先列表后子页面，电脑左列表右内容；分区叫法用用户语言（我的风格、我的形象、鱼搭助手、重复的衣服、次数与点数、账号与安全、外观……），?section= 的键名不变以兼容旧链接；新增分区放进对应分组，不要再加解释副标题。
- 首次体验（src/views/WelcomePage.vue、src/onboarding/welcome.ts，server#239）：注册后四步、每步可跳过（你是 → 喜欢的感觉 → 挑常见单品 → 第一套）；性别只写个人资料 sex，不问年龄与身材；常见单品默认不勾、只导入用户点选的；完成后进“今天”，不自动播放新手指引，只在“今天”卡片上一次性提示滑动。
- 界面文案用 server 设计（一）第五节词表：整理中、收进衣柜、等你确认、再认一次、次数、上身图、形象、搭配（编辑器里每套叫“搭配”、衣物叫“单品”，“画板”“人物贴纸”保留）；不要再出现未入柜、组合台、OOTD、模特、贴纸、AI 额度。助手和模型用的提示文本、与服务端报错比对的字符串不在此列。管理员功能在 /admin（复用“我的”外壳），不放进“我的”。衣柜顶部的“整理中”横排见 src/wardrobe/SortingStrip.vue。
- 行为分析埋点（smart-closet-server#279）：事件只经 src/services/analytics.ts 上报（其他文件不得写 /api/t，也不加载外部统计脚本，守护测试 tests/analytics.test.ts）；事件与页面以 server 的 analytics/events.json 为准，用 npm run sync:analytics 生成 src/services/analyticsEvents.generated.ts，勿手改；属性只能是枚举或布尔，不报 id、名称、搜索与聊天内容；新增页面路由要同步 server 的 events.json pages（路由模板，/admin* 不报）；管理员、mock、请勿追踪、用户关闭时不发任何请求；“帮助改进鱼搭”开关在“我的 → 账号与安全”（SettingsAccountSection.vue），统计未启用或管理员不显示；“今天”左滑只多一行计数，不得发推荐反馈。
- 原生应用约定（smart-closet-server 的 docs/design/2026-11-21-原生应用：Capacitor双端设计.md，构建见 docs/native-app.md）：原生能力只经 src/services/native.ts（平台判断、保存与分享、触感、返回键、状态栏、启动图），其他文件不得 import `@capacitor/*`，插件在 native.ts 里写在 `if (NATIVE_BUILD)` 块中动态加载（N4，tests/native.test.ts 守护）；发往后端的请求一律经 src/services/clientFetch.ts（原生应用带 X-Closet-Client，426 APP_UPDATE_REQUIRED 只弹一次“鱼搭有新版本”），不要再直接写 fetch；`capacitor.config.ts` 的 CapacitorHttp 必须保持关闭，否则 src/agent/sse.ts 的助手流式回复失效；网页版不变（N5）：VITE_NATIVE 不为 true 时构建产物与行为与改动前一致，原生分支只用 isNative() 判断、网页分支保持原样；应用内暂不开放收费购买与兑换（余额照常显示）、/admin、在其他设备登录、安装到桌面与 Service Worker（N7）；纯逻辑放 src/domain/native-*.ts 并单测。
