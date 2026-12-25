/**
 * 软键盘是否弹出：安卓弹键盘时会把页面压矮。只看“正在输入、同一宽度下比见过的最大高度矮了一截”，
 * 转屏（宽度变化）重新起算，避免把横屏当成键盘。纯逻辑，不依赖 Capacitor。
 */
export function keyboardTracker(minimum = 120) {
  let width = 0, tallest = 0
  return (size: { width: number; height: number }, typing: boolean): boolean => {
    if (size.width !== width) { width = size.width; tallest = size.height }
    tallest = Math.max(tallest, size.height)
    return typing && tallest - size.height > minimum
  }
}
