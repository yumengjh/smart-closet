export type AddView = 'loading' | 'quick' | 'single' | 'multiple'

/** 添加衣物页显示哪一套界面：由路由和快录能力决定，没有用户可切换的模式。quickEnabled 为 undefined 表示能力还没读到。 */
export function addView(input: { mode?: unknown; from?: unknown; quickEnabled?: boolean }): AddView {
  if (input.mode === 'multiple') return 'multiple'
  if (input.mode === 'single' || input.from === 'tryon') return 'single'
  if (input.quickEnabled === undefined) return 'loading'
  return input.quickEnabled ? 'quick' : 'single'
}
