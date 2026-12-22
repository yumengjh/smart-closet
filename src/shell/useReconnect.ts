import { onMounted, onUnmounted } from 'vue'
import { isNative } from '../services/native'

/** 应用里断网又恢复时调用（页面自己判断要不要重试）；网页保持原来的“再试一次”，不自动重试。 */
export function useReconnect(again: () => void) {
  if (!isNative()) return
  onMounted(() => window.addEventListener('online', again))
  onUnmounted(() => window.removeEventListener('online', again))
}
