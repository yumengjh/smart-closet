import { ref } from 'vue'

/** 公告浮层（弹窗、详情）的共享状态：数量用来让顶部横幅暂停滚动，栈顶才响应 Esc，滚动锁按次数还原。 */
export const openLayers = ref(0)
const stack: symbol[] = []
let savedOverflow: string | null = null

export function pushLayer(token: symbol) {
  if (stack.includes(token)) return
  if (!stack.length) { savedOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden' }
  stack.push(token); openLayers.value = stack.length
}
export function popLayer(token: symbol) {
  const at = stack.indexOf(token)
  if (at < 0) return
  stack.splice(at, 1); openLayers.value = stack.length
  if (!stack.length && savedOverflow !== null) { document.body.style.overflow = savedOverflow; savedOverflow = null }
}
export const isTopLayer = (token: symbol) => stack[stack.length - 1] === token
