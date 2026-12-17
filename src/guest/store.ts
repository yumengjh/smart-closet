// 游客状态：开关与快照（读 /api/app/guest 与 /api/guest/snapshots/{version}）、注册面板、本机记录的响应式镜像。
// 游客页面从这里取数据，不调用任何正式接口。
import { computed, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { useClosetStore } from '../stores/closet'
import { usingMocks } from '../services/api'
import { reportGuestRegistered, setGuestMode, trackGuest } from '../services/analytics'
import { guestApi } from './api'
import { clearGuest, hasGuestData, readGuest, readPrefs, updatePrefs, writeGuest } from './local'
import type { GuestData, GuestEntries, GuestOccasion, GuestPrefs, GuestReason, GuestSnapshot, GuestVariant, SnapshotVariant } from './types'

export const FROM_KEY = 'yuda.guest.from'
export const LATER_KEY = 'yuda.guest.later'

const session = () => { try { return sessionStorage } catch { return null } }

export const useGuestStore = defineStore('guest', () => {
  const closet = useClosetStore()
  const enabled = ref(false)
  const loaded = ref(false)
  const version = ref<string | null>(null)
  const variants = ref<GuestVariant[]>([])
  const entries = ref<GuestEntries>({ try: true, renders: true, models: true, creations: true })
  const snapshot = shallowRef<GuestSnapshot | null>(null)
  const snapshotError = ref('')
  const snapshotLoading = ref(false)
  const prefs = ref<GuestPrefs>(readPrefs())
  const data = ref<GuestData>(readGuest())
  const sheet = ref<{ open: boolean; reason: GuestReason }>({ open: false, reason: 'ME' })
  const transferOpen = ref(false)
  const snapshots = new Map<string, GuestSnapshot>()
  let statusTask: Promise<void> | undefined

  /** 没登录且游客体验开启：此时路由才挂载游客版页面。 */
  const active = computed(() => enabled.value && !closet.user)
  watch(active, on => setGuestMode(on), { immediate: true })

  async function ensureStatus(force = false) {
    if (usingMocks) { loaded.value = true; return }
    if (force) { statusTask = undefined }
    statusTask ??= (async () => {
      try {
        const status = await guestApi.status()
        enabled.value = status.enabled === true && Boolean(status.snapshot)
        version.value = enabled.value ? status.snapshot ?? null : null
        variants.value = enabled.value ? status.variants ?? [] : []
        if (status.entries) entries.value = status.entries
      } catch { enabled.value = false; version.value = null }
      finally { loaded.value = true }
    })()
    await statusTask
  }

  /** 拉取当前版本的快照（按版本缓存在内存）；版本过期（404 或 409）时重新读开关再取一次。 */
  async function ensureSnapshot(): Promise<GuestSnapshot | null> {
    if (snapshot.value && snapshot.value.version === version.value) return snapshot.value
    snapshotLoading.value = true; snapshotError.value = ''
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!version.value) break
        const cached = snapshots.get(version.value)
        if (cached) { snapshot.value = cached; return cached }
        try {
          const next = await guestApi.snapshot(version.value)
          snapshots.set(next.version, next); snapshot.value = next
          return next
        } catch (cause) {
          const status = (cause as { status?: number }).status
          if (attempt === 0 && (status === 404 || status === 409)) { await ensureStatus(true); continue }
          throw cause
        }
      }
      return null
    } catch (cause) { snapshotError.value = cause instanceof Error ? cause.message : '示例衣柜暂时没打开'; return null }
    finally { snapshotLoading.value = false }
  }

  /** 当前看的分套：本机选择优先，不在快照里就取第一个有内容的。 */
  const variant = computed<GuestVariant | null>(() => {
    const list = variants.value
    if (prefs.value.variant && list.includes(prefs.value.variant)) return prefs.value.variant
    return list[0] ?? null
  })
  const showcase = computed<SnapshotVariant | null>(() => (variant.value && snapshot.value?.variants[variant.value]) || null)
  function setVariant(next: GuestVariant) {
    if (next === variant.value) return
    prefs.value = updatePrefs({ variant: next })
    trackGuest('variant_switch', { variant: next })
  }
  function setPrefs(patch: Partial<GuestPrefs>) { prefs.value = updatePrefs(patch) }
  function setOccasion(occasion: GuestOccasion) { setPrefs({ occasion }) }

  // 本机记录：每次改动都写回本机并刷新镜像。
  function save(next: GuestData) { data.value = writeGuest(next) }
  function reload() { data.value = readGuest() }
  function clear() { clearGuest(); data.value = readGuest(); trackGuest('local_clear') }
  const hasLocal = computed(() => hasGuestData(data.value))

  /** 第一次存进本机时提示一次。 */
  function firstSaveTip(info: (text: string) => void) {
    if (prefs.value.tipShown) return
    info('先存在这台设备上，清除浏览器数据就没了。注册后可以一键转到账号。')
    setPrefs({ tipShown: true })
  }

  function openAuth(reason: GuestReason, from: 'banner' | 'nav' | 'card' | 'sheet' = 'nav') {
    sheet.value = { open: true, reason }
    trackGuest('auth_prompt', { reason, from })
  }
  function closeAuth() { sheet.value = { ...sheet.value, open: false } }
  /** 点注册或登录：记下来路，登录成功后据此补报 registered。 */
  function markAuthClick(kind: 'register' | 'login') {
    try { session()?.setItem(FROM_KEY, kind) } catch { /* 存储不可用时只是不补报 */ }
    trackGuest(kind === 'register' ? 'register_click' : 'login_click', { reason: sheet.value.reason })
  }

  // 刚从游客变成登录用户：注册来的补报一次 registered；本机还有记录就弹转移弹窗。
  watch(() => closet.user?.username, (name, previous) => {
    if (!name || previous) return
    let from: string | null = null
    try { from = session()?.getItem(FROM_KEY) ?? null; session()?.removeItem(FROM_KEY) } catch { /* ignore */ }
    if (from === 'register') reportGuestRegistered()
  })
  /** 登录用户本机还有记录且游客体验开着：弹出转移弹窗（以后再说在本次会话内不再弹）。 */
  async function offerTransfer() {
    reload()
    if (!closet.user || closet.user.mustChangePassword || !hasGuestData(data.value) || usingMocks) return
    try { if (session()?.getItem(LATER_KEY) === '1') return } catch { /* ignore */ }
    await ensureStatus()
    if (enabled.value && closet.user) transferOpen.value = true
  }
  function postponeTransfer() { transferOpen.value = false; try { session()?.setItem(LATER_KEY, '1') } catch { /* ignore */ } }

  return {
    enabled, loaded, version, variants, entries, snapshot, snapshotError, snapshotLoading, prefs, data, sheet, transferOpen, active, variant, showcase, hasLocal,
    ensureStatus, ensureSnapshot, setVariant, setPrefs, setOccasion, save, reload, clear, firstSaveTip, openAuth, closeAuth, markAuthClick, offerTransfer, postponeTransfer,
  }
})
