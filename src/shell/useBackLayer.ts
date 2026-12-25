import { onScopeDispose, watch, type WatchSource } from 'vue'
import { pushBackLayer } from '../domain/back-layers'

/** open 为真期间，安卓返回键先调用 close，不离开当前页面。组件卸载时自动撤销。网页没有返回键事件，不受影响。 */
export function useBackLayer(open: WatchSource<boolean>, close: () => void) {
  let release: (() => void) | undefined
  watch(open, on => {
    if (on) release ??= pushBackLayer(close)
    else { release?.(); release = undefined }
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => release?.())
}
