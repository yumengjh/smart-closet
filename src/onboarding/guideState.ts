import { ref } from 'vue'

/** 新手指引正在播放：衣柜页这时不自动弹“常见单品”引导，免得两层弹窗叠在一起。 */
export const guideRunning = ref(false)
/** 衣柜页的“常见单品”引导开着：新手指引等它关了再弹。 */
export const guideHeld = ref(false)
