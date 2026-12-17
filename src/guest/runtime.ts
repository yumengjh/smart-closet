// 游客数据源的运行状态：由游客 store 写入，请求入口（services/api.ts、platform.ts 等）只读。
// 不引入 vue，便于单测，也让 services 层不依赖 pinia。
import type { GuestSnapshot, GuestVariant, SnapshotVariant } from './types.ts'

type State = { active: boolean; snapshot: GuestSnapshot | null; variant: GuestVariant | null; epoch: number }
const state: State = { active: false, snapshot: null, variant: null, epoch: 0 }
let gateListener: ((reason: string) => void) | null = null

/** 没登录、游客体验开启、快照已加载：此时所有请求交给游客数据源，不发网络请求。 */
export const guestActive = () => state.active && state.snapshot !== null
export function setGuestRuntime(next: { active: boolean; snapshot: GuestSnapshot | null; variant: GuestVariant | null }) {
  state.active = next.active; state.snapshot = next.snapshot; state.variant = next.variant
}
export const bumpGuestEpoch = () => ++state.epoch
export const guestSnapshot = () => state.snapshot
export const guestVariantName = (): GuestVariant => state.variant ?? 'DEFAULT'
export function guestDataset(): SnapshotVariant | null {
  const snapshot = state.snapshot
  if (!snapshot) return null
  return snapshot.variants[guestVariantName()] ?? snapshot.variants.DEFAULT ?? Object.values(snapshot.variants)[0] ?? null
}
/** 全局监听（GuestAuthSheet 所在的外壳挂载时注册）：拦下的操作据此打开注册面板。 */
export function onGuestGate(listener: ((reason: string) => void) | null) { gateListener = listener }
export const notifyGuestGate = (reason: string) => gateListener?.(reason)
