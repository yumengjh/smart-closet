// 注册面板文案（计划第五节，照原样使用）。
import type { GuestReason } from './types.ts'

export const REASON_TEXT: Record<GuestReason, { title: string; text: string }> = {
  WANT: { title: '想穿就收下', text: '注册后，想穿的搭配会一直留在你的衣柜里。' },
  ADD: { title: '收你自己的衣服', text: '注册后就能拍照、从相册添加，鱼搭帮你抠图、认品类。' },
  ASSISTANT: { title: '问鱼搭', text: '注册后可以让鱼搭帮你找衣服、配一套、答疑。' },
  SEARCH: { title: '在你的衣柜里找', text: '注册后，一句话或一张图就能翻遍你的衣柜。' },
  RENDER: { title: '穿上看看', text: '注册后，存好的搭配可以生成你的上身图。' },
  LIVE: { title: '对镜试衣', text: '注册后，打开摄像头就能实时换装。' },
  SAVE: { title: '保存下来', text: '注册后，你的搭配和设置都会跟着账号走。' },
  SWAP: { title: '换一件', text: '注册后，一件不合适，可以一键换成你衣柜里更搭的。' },
  EXPLAIN: { title: '为什么这样搭', text: '注册后，每一套都能看到为什么这样搭。' },
  TASTE: { title: '让推荐更合你', text: '注册后，设置你的风格和资料，推荐会更合你。' },
  ME: { title: '欢迎来到鱼搭', text: '注册后，衣柜、搭配和上身图都会跟着账号走。' },
}
export const SHEET_FOOT = '刚才挑的单品和搭配，注册后可以一键转到账号。'
export const LOCAL_NOTE = '存在这台设备上 · 注册后转到账号'
export const PRIVACY_NOTE = '继续浏览即表示你同意'
export const isGuestReason = (value: string): value is GuestReason => value in REASON_TEXT
