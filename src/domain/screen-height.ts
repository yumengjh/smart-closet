let supported: boolean | undefined

/**
 * 写在模板或内联样式里的 dvh 高度（抽屉、浮层）：旧内核（Chrome 108 以前）不认 dvh，整条高度会失效，换成 vh。
 * 样式表里的 dvh 由 scripts/legacy-webview-css.ts 在原生构建时处理。
 */
export function screenHeight(value: string): string {
  supported ??= typeof CSS === 'undefined' || !CSS.supports || CSS.supports('height', '1dvh')
  return supported ? value : value.replace(/dvh\b/g, 'vh')
}
