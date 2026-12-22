// 新手指引（二期）的纯逻辑：步骤文案、按屏上元素挑目标、本机是否看过、什么时候能自动弹出。不碰 DOM，便于单测。
// 设计见 smart-closet-server docs/design/2026-12-03-新手指引二期：给第一次打开鱼搭的人.md。

/** 按浏览器记，不按账号：换一台电脑、换个浏览器（评委、新用户）都会再弹一次；同一浏览器换账号不重复弹。 */
export const GUIDE_KEY = 'yuda.guide.v2'

export type Placement = 'top' | 'bottom'
/** 一个候选目标：按顺序找第一个在屏上的；可以带自己的文案（比如衣柜空着时换一种说法）。 */
export type TourTarget = { selector: string; title?: string; description?: string }
export type TourStep = {
  id: string
  /** 这一步所在的页面；不写就留在当前页（底部导航、问鱼搭这类每页都有的入口）。 */
  route?: string
  /** 页面参数，比如镜头试穿是 /try?mode=live；同一路径参数不同也要换页。 */
  query?: Record<string, string>
  /** 元素不在屏上就跳过这一步（衣柜空着时没有“全部 / 已拥有”和“衣架 / 平铺”）。 */
  optional?: boolean
  /** 只对开了镜头试穿的账号播放。 */
  needs?: 'live'
  /** 气泡上方的小标签，对应欢迎卡片上的“收 / 找 / 搭 / 看”。 */
  kicker: string
  /** 文案里的 {wanted} 换成用户自定义的种草显示名。 */
  title: string
  description: string
  /** 电脑宽度（≥1024）时追加的一句，比如快捷键。 */
  wideExtra?: string
  targets: TourTarget[]
}

/** 欢迎卡片：一句话讲清鱼搭是什么，四个动作，再加三句让人放心的话。 */
export const INTRO = {
  title: '欢迎来到鱼搭',
  lead: '你的 AI 数字衣柜。把衣服收进来，鱼搭每天从你自己的衣柜里搭好穿什么。',
  verbs: [
    { key: 'collect', verb: '收', text: '拍一张就收进衣柜，自动抠图、认品类' },
    { key: 'find', verb: '找', text: '一句话或一张图，找到想穿的那件' },
    { key: 'match', verb: '搭', text: '按场合和天气搭好几套，每件都有理由' },
    { key: 'look', verb: '看', text: '做张上身图，或对着镜子试衣' },
  ],
  promises: ['搭配由代码计算，换多少次都不花次数', '搜图用的照片不出鱼搭的服务器', '要花次数的事，都先问你再开始'],
} as const

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'occasion', route: '/today', kicker: '搭', title: '先选今天去哪儿',
    description: '日常、上班、约会……点一下，鱼搭就从你自己的衣柜里配好几套。搭配是按规则算出来的，不调用 AI 模型，也不花次数。',
    targets: [{ selector: '.today-occasions' }],
  },
  {
    id: 'deck', route: '/today', kicker: '搭', title: '左滑换一套，右滑就穿它',
    description: '点开卡片，能看到每件为什么入选；不满意哪件，就只换那一件。喜欢的点 ☆ 收进想穿。',
    targets: [
      { selector: '.cover-actions' },
      { selector: '.today-done', title: '今天已经选好了', description: '右滑或点“就穿这套”会记下今天穿了什么，之后的推荐会参考它。想再挑，点“再看看别的”。' },
      { selector: '.today-state', title: '衣柜还空着', description: '先放几件衣服进来，这里每天就会出现搭配。最快的办法：从常见单品里挑几件你也有的。' },
    ],
  },
  {
    id: 'add', kicker: '收', title: '拍一张，收进衣柜',
    description: '拍照、相册多选、直接粘贴都行。抠图在鱼搭自己的服务器上完成，品类和颜色会自动填好；认错了改一下，改过的不会再被覆盖。',
    targets: [{ selector: '.mobile-add' }, { selector: '.dock-add' }],
  },
  {
    id: 'tabs', route: '/wardrobe', kicker: '衣柜', title: '衣柜里分四栏',
    description: '“衣服”是单件；“搭配”是存下来的整套；“穿搭收藏”放你截图存下的参考穿搭，能拆出单品；“等你确认”是新收的衣服里要你看一眼的。',
    targets: [{ selector: '.closet-tabs' }],
  },
  {
    id: 'ownership', route: '/wardrobe', optional: true, kicker: '衣柜', title: '全部、已拥有、{wanted}',
    description: '网上看中、还没买的衣服可以记成“{wanted}”，和已拥有的分开看。推荐只用已拥有的，不会把{wanted}当成你已经有的衣服。',
    targets: [{ selector: '.closet-ownership' }],
  },
  {
    id: 'layout', route: '/wardrobe', optional: true, kicker: '衣柜', title: '衣架和平铺两种看法',
    description: '“衣架”像打开衣柜，一件件挂着，旁边的滑块可以拖动松紧；“平铺”一格一件，翻找更快。',
    targets: [{ selector: '.closet-layout' }],
  },
  {
    id: 'search', route: '/wardrobe', kicker: '找', title: '一句话找衣服',
    description: '搜“黑色西裤”“适合海边的上衣”，或者点相机用图片搜。每件结果都写着为什么找到它；衣柜里没有，就直接告诉你没有。',
    targets: [{ selector: '.closet-search' }],
  },
  {
    id: 'make', route: '/try', kicker: '看', title: '做张图',
    description: '第一张效果是上身图：选一套存好的搭配，穿在你的形象上；后面是各种创作效果。生成前会先告诉你用哪个档位、要几次，确认才开始。',
    targets: [{ selector: '.tm-effects' }, { selector: '.try-hub-top' }],
  },
  {
    id: 'album', route: '/try', kicker: '看', title: '做好的图都在“我的图”',
    description: '生成要等一会儿，不用守着；进行中这里会亮一个小红点，做好的上身图和作品都收在这里。',
    targets: [{ selector: '.try-hub-album' }],
  },
  {
    id: 'switch', route: '/try', needs: 'live', kicker: '看', title: '切到对镜试衣',
    description: '打开摄像头，衣服实时穿到你身上，还能拍照、录视频。',
    targets: [{ selector: '.try-hub-switch' }],
  },
  {
    id: 'looks', route: '/try', query: { mode: 'live' }, needs: 'live', optional: true, kicker: '看', title: '精选整套，衣柜空着也能试',
    description: '挑好的整套搭配，点一下就能直接上身试。',
    targets: [{ selector: '.try-live-looks' }],
  },
  {
    id: 'upload', route: '/try', query: { mode: 'live' }, needs: 'live', optional: true, kicker: '看', title: '传一张试试',
    description: '网上看到的、手机里的衣服图都能直接试。只用来试穿，7 天后自动删除。',
    targets: [{ selector: '.try-live-upload' }],
  },
  {
    id: 'pick', route: '/try', query: { mode: 'live' }, needs: 'live', optional: true, kicker: '看', title: '从自己的衣服开始',
    description: '选一件或一整套搭配；不选也行，进了镜头还能换。',
    targets: [{ selector: '.try-live-pick:not(.try-live-looks):not(.try-live-upload)' }],
  },
  {
    id: 'camera', route: '/try', query: { mode: 'live' }, needs: 'live', kicker: '看', title: '点“打开镜头”才开始',
    description: '点了才会打开摄像头、开始计时，画面只在试穿时传给试穿服务。今天还剩多少时长、怎么算，都写在上面。',
    targets: [{ selector: '.try-live-cta' }],
  },
  {
    id: 'assistant', kicker: '问', title: '不会就问鱼搭',
    description: '想找衣服、要搭配、不知道怎么用，直接问它。它要帮你保存或者要花次数时，会先给你一张确认卡，你点了才算。',
    wideExtra: '电脑上按 ⌘K / Ctrl K 随时叫它。',
    targets: [{ selector: '.assistant-dock-entry' }],
  },
  {
    id: 'me', kicker: '我的', title: '偏好和帮助都在“我的”',
    description: '常穿风格、我的形象、次数和帮助文章都在这里。想再看一遍这份指引，点“我的 → 新手指引”。',
    targets: [{ selector: '.shell-dock a[href$="/settings"]' }],
  },
]

/** 按账号能力挑这次要播的步骤：没开镜头试穿就不讲镜头试穿。 */
export function planSteps(options: { live: boolean }, steps: readonly TourStep[] = TOUR_STEPS): TourStep[] {
  return steps.filter(step => step.needs !== 'live' || options.live)
}

/** 这一步要不要先换页：路径不同，或者 query 和要求的不一样（只认步骤里写的键；没写 query 的步骤要求不带 mode）。 */
export function needsNavigation(step: TourStep, path: string, query: Record<string, unknown>): boolean {
  if (!step.route) return false
  if (path !== step.route) return true
  const wanted = step.query ?? {}
  if (!step.query && query.mode) return true
  return Object.entries(wanted).some(([key, value]) => query[key] !== value)
}

export type ResolvedStep = { kicker: string; title: string; description: string; selector: string | null }
/** 按顺序挑第一个在屏上的目标；一个都没有就居中显示（selector 为 null），文案用这一步的默认说法。 */
export function resolveStep(step: TourStep, onScreen: (selector: string) => boolean, wide: boolean, wanted = '种草'): ResolvedStep {
  const hit = step.targets.find(target => onScreen(target.selector))
  const fill = (text: string) => text.replaceAll('{wanted}', wanted)
  const description = fill(hit?.description ?? step.description) + (wide && step.wideExtra ? step.wideExtra : '')
  return { kicker: step.kicker, title: fill(hit?.title ?? step.title), description, selector: hit?.selector ?? null }
}

/** 目标在屏幕下半部分（底部导航）时气泡放上面，否则放下面（手机顶栏的问鱼搭、页面顶部的场合）。 */
export function placementFor(rect: { top: number; bottom: number }, viewportHeight: number): Placement {
  return (rect.top + rect.bottom) / 2 > viewportHeight / 2 ? 'top' : 'bottom'
}

/** 最后一张卡片：衣柜空着先引导放衣服；有衣服就只留一个“开始用”，关掉卡片留在当前页。 */
export function finishActions(closetEmpty: boolean): { key: 'presets' | 'add' | 'close'; label: string; primary: boolean }[] {
  return closetEmpty
    ? [{ key: 'presets', label: '从常见单品挑几件', primary: true }, { key: 'add', label: '拍一件', primary: false }]
    : [{ key: 'close', label: '开始用鱼搭', primary: true }]
}

/** 全屏页（首次体验、镜头试穿）和管理页不弹；首次体验走完回到主界面再弹。 */
export function canAutoStart(path: string): boolean {
  return !['/welcome', '/login', '/register', '/forgot', '/feedback'].includes(path) && !path.startsWith('/try-on') && path !== '/mirror' && !path.startsWith('/admin')
}

type Store = Pick<Storage, 'getItem' | 'setItem'> | undefined
/** 存储不可用（无痕、被禁）时当作看过，避免每次打开都弹。 */
export function guideSeen(store: Store = globalThis.localStorage): boolean {
  try { return !store || store.getItem(GUIDE_KEY) === 'done' } catch { return true }
}
export function markGuideSeen(store: Store = globalThis.localStorage) {
  try { store?.setItem(GUIDE_KEY, 'done') } catch { /* storage blocked */ }
}
