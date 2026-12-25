// 返回键要先收起的页面状态（批量选择、镜头里的面板、新手指引这些不是弹层、也不响应 Esc 的状态）。
// 后打开的先收；纯逻辑，不依赖 Vue 与 Capacitor。对话框、抽屉这类弹层由 services/native.ts 按元素识别，不用登记。
type Layer = { close: () => void }
const layers: Layer[] = []

/** 登记一层，返回撤销登记的函数。 */
export function pushBackLayer(close: () => void): () => void {
  const layer: Layer = { close }
  layers.push(layer)
  return () => { const at = layers.indexOf(layer); if (at >= 0) layers.splice(at, 1) }
}

export function hasBackLayer(): boolean { return layers.length > 0 }

/** 收起最上面一层。撤销登记由状态变化触发（见 shell/useBackLayer），正忙着不能收的层会留在原处。 */
export function closeTopBackLayer(): boolean {
  const layer = layers.at(-1)
  layer?.close()
  return Boolean(layer)
}
