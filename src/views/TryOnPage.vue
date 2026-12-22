<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { goBack } from '../shell/goBack'
import { App } from 'ant-design-vue'
import { CameraOutlined, SwapOutlined, LeftOutlined, PictureOutlined, DownloadOutlined, DeleteOutlined, PlusOutlined, ExpandOutlined, CompressOutlined, InfoCircleOutlined, LoadingOutlined, BorderOutlined, ColumnWidthOutlined, EyeOutlined, EyeInvisibleOutlined, RightOutlined, PoweroffOutlined, CheckCircleFilled, ExclamationCircleFilled, BulbOutlined, SoundOutlined, SoundFilled, WifiOutlined, CloseOutlined, EllipsisOutlined, ClearOutlined, LayoutOutlined, UserOutlined } from '@ant-design/icons-vue'
import { tryOnApi, emergencyStop, duration, finished, mediaUrl, type Candidate, type Capabilities, type Look, type LookCategory, type Media, type Prepared, type Selection, type Session } from '../tryon/api'
import { useRealtimeOffer } from '../tryon/realtimeOffer'
import { StartTiming } from '../tryon/startTiming'
import { reportRealtimeStart } from '../services/eta'
import JobEta from '../components/try/JobEta.vue'
import { TryOnCamera } from '../tryon/camera'
import { frameCanvas, photo, startRecording, type Recorder } from '../tryon/recording'
import { setTryOnAccess, tryOnAccess } from '../tryon/access'
import { onAccountChange, accountIsStale } from '../domain/accountSession'
import { ApiError } from '../domain/apiError'
import { isTransientRequestFailure } from '../domain/network'
import MediaPreview from '../tryon/MediaPreview.vue'
import TryOnPicker from '../tryon/TryOnPicker.vue'
import { useBillingStore } from '../billing/store'
import TryOnQuota from '../tryon/TryOnQuota.vue'
import { framingHint, lookRole, WEAR_GROUPS } from '../tryon/context'
import { stageLabel, type StartupStage } from '../tryon/diagnostic'
import TryOnShutter from '../tryon/TryOnShutter.vue'
import TryOnFilmstrip from '../tryon/TryOnFilmstrip.vue'
import { playSound, soundEnabled, toggleSound } from '../services/sound'
import TryOnGuide from '../tryon/TryOnGuide.vue'
import { PART_LABEL, VoiceGate, bodySpan, coverage, guideLine, isFar, partsFor, projectY, scopeOf, type Device, type Setup } from '../tryon/guide'
import { hush, say, setVoice, voiceChosen, voiceOn, voiceSupported } from '../tryon/voice'
import { ASPECTS, CAMERA_LAYOUT_QUERY, CONNECT_STEPS, aspectOf, autoFit, connectStep, cornerPosition, defaultAspect, nearestCorner, pipSize, presetOf, shutterIntent, swipeDirection, tryOnPhase, type AspectValue, type Box, type CaptureMode, type Corner, type Fit, type Insets } from '../tryon/stage'
import OutfitThumbnail from '../components/OutfitThumbnail.vue'
import { AbsenceWatch, SteadyCheck, checkFrame, present, type Absence, type FrameCheck, type Point } from '../tryon/pose/checks'
import { PoseSampler, poseFailureLabel, type PoseStatus } from '../tryon/pose/sampler'
import { shrinkImage, formatBytes, type Shrunk } from '../tryon/shrink'
import { probeNetwork, describeProbe, describeStream, saveData, sdkQualityLabel, type NetworkProbe } from '../tryon/network'
import { apiUrl, thumbUrl } from '../services/urls'
import { LOOK_TAB, SWIPE_TIP_KEY, addSelection, droppedHint, hasLook, initialPickerTab, liveSource, neighborLook, takeTemporary, toggleSelection, type SelectedChip, type SelectionChange } from '../tryon/selection'
import { PoseHold, followable, matchScore, overlayBox } from '../tryon/pose/follow'
import TryOnFollow from '../tryon/TryOnFollow.vue'
import PoseFigure from '../ootd/PoseFigure.vue'
import { platformRequest, type Pose, type PoseCatalog } from '../services/platform'
import { track } from '../services/analytics'
import { haptic, isNative, saveImageWithNotice } from '../services/native'
import type { Outfit } from '../domain/outfit'
import { putModelTiers, type Tier } from '../services/modelTiers'
import { premiumConsent, savePremiumConsent, premiumNetworkNoticeNeeded, savePremiumNetworkNotice } from '../tryon/consent'

const route = useRoute(), router = useRouter(), { message, modal } = App.useApp()
const host = ref<HTMLElement>(), stage = ref<HTMLElement>(), stageArea = ref<HTMLElement>(), body = ref<HTMLElement>(), topbar = ref<HTMLElement>(), dock = ref<HTMLElement>(), historySlot = ref<HTMLElement>(), freezeCanvas = ref<HTMLCanvasElement>(), cap = ref<Capabilities | null>(null)
const loading = ref(true), cameraReady = ref(false), busy = ref(false), error = ref(''), frameReady = ref(false)
const selectedTier = ref<Tier>('STANDARD'), savingTier = ref(false)
const tierChoices = computed(() => cap.value?.tiers && cap.value.tiers.length > 1 ? cap.value.tiers : [])
const { ready: tierReady, remaining: dailyRemaining, notice: tierNotice, price: tierPrice, points: tierPoints, paid: tierPaid, needsPoints } = useRealtimeOffer(cap, selectedTier)
const timingNotice = computed(() => selectedTier.value === 'PREMIUM' ? '高质量试穿从第一帧试穿画面开始计时。' : '标准试穿连接后计时，没有生成试穿画面不扣时长。')
function confirmPremium(): Promise<boolean> {
  if (premiumConsent()) return Promise.resolve(true)
  return new Promise<boolean>(resolve => {
    modal.confirm({ title: '使用高质量试穿', content: '高质量试穿由另一家服务商处理。该服务商的条款允许其保存并使用试穿画面来改进服务，我们正在争取更严格的约定。', okText: '同意并继续', cancelText: '取消', onOk: () => { resolve(true) }, onCancel: () => { resolve(false) } })
  }).then(accepted => {
    if (!accepted || disposed) return false
    if (savePremiumConsent()) return true
    message.error('无法在本机保存同意，请检查浏览器存储设置后重试。')
    return false
  })
}
async function chooseTier(tier: Tier) {
  if (savingTier.value || busy.value || live.value || tier === selectedTier.value) return
  const attempt = action
  savingTier.value = true
  try {
    if (tier === 'PREMIUM' && !await confirmPremium()) return
    if (disposed || attempt !== action || busy.value || live.value) return
    const result = await putModelTiers({ realtime: tier })
    const saved = result.realtime.selected
    if (!disposed && attempt === action && cap.value?.tiers?.some(item => item.tier === saved)) {
      selectedTier.value = saved
      cap.value = { ...cap.value, selectedTier: saved }
      setTryOnAccess(cap.value)
    }
  } catch { message.error('保存选择失败，请重试。') }
  finally { savingTier.value = false }
}
const garments = ref<Candidate[]>([]), outfits = ref<Outfit[]>([]), selected = ref<Selection[]>([])
const garmentsLoading = ref(true), outfitsLoading = ref(true), looksLoading = ref(true), checkingSession = ref(true)
// 精选整套（server 设计 2026-11-22 6.2）：只能单独试；镜头里左右滑动换同一分类的上一套 / 下一套。
const looks = ref<Look[]>([]), lookCategories = ref<LookCategory[]>([])
const prepared = ref<Prepared | null>(null), lease = ref<Session | null>(null), picker = ref(false), tab = ref('衣柜'), historyOpen = ref(false)
const endingSessionId = ref<string>()
const media = ref<Media[]>([]), sessionHistory = ref<Session[]>([]), historyPage = ref(1), garmentPage = ref(1), historyBusy = ref(false), search = ref('')
const temporary = ref<{ id: string; imageUrl: string; expiresAtMs: number; role?: string }[]>([]), uploading = ref(false), uploadPhase = ref(''), importChoice = ref<File | null>(null), importRole = ref<string>(), importWhere = ref<'auto' | 'pick'>('auto'), importError = ref('')
const recording = ref(false), recordingBusy = ref(false), recordingSeconds = ref(0), uploadedBytes = ref(0), recordingError = ref('')
const selectedOutfit = ref<string | null>(null), selectingOutfit = ref<string | null>(null), pendingOutfit = ref<string | null>(null), preparing = ref(false)
const captureMode = ref<CaptureMode>('拍照'), busyPhase = ref(''), latestBusy = ref(false), startupStage = ref<StartupStage | undefined>()
const startTiming = new StartTiming(reportRealtimeStart), startedAtMs = ref(0)
const silentChoice = ref(false), microphoneError = ref(''), now = ref(Date.now()), historyFilter = ref('全部')
let camera: TryOnCamera | undefined, recorder: Recorder | undefined, action = 0, pulseRunning = false, pulseAgain = false, pulseTimer = 0, clockTimer = 0, rebuildTimer = 0, disposed = false, searchTimer = 0, garmentRequest = 0
const live = computed(() => !finished(lease.value))
const queued = computed(() => lease.value?.state === 'QUEUED')
const offered = computed(() => lease.value?.state === 'OFFERED')
const generating = computed(() => frameReady.value && ['WAITING_FRAME', 'GENERATING'].includes(lease.value?.state || ''))
const reclaiming = computed(() => live.value && (lease.value?.id === endingSessionId.value || ['STOPPING', 'UNKNOWN'].includes(lease.value?.state || '')))
const visibleMedia = computed(() => media.value.filter(m => historyFilter.value === '全部' || m.type === (historyFilter.value === '照片' ? 'PHOTO' : 'VIDEO')))
const remaining = computed(() => {
  const s = lease.value
  if (!s || finished(s)) return dailyRemaining.value
  if (s.connectedAtMs) return Math.max(0, s.reservedPoints - Math.floor((now.value - s.connectedAtMs) / 1000))
  return s.reservedPoints
})
const waitSeconds = computed(() => Math.max(0, Math.ceil(((lease.value?.deadlineAtMs || 0) - now.value) / 1000)))
const phase = computed(() => tryOnPhase({ enabled: Boolean(cap.value?.enabled), cameraReady: cameraReady.value, busy: busy.value, live: live.value, queued: queued.value, offered: offered.value, reclaiming: reclaiming.value, frameReady: frameReady.value, recording: recording.value }))
const status = computed(() => {
  switch (phase.value) {
    case 'preview': return `本地预览 · 今日 ${duration(remaining.value)}`
    case 'queued': return `排队中 · ${waitSeconds.value} 秒`
    case 'offered': return `轮到你了 · ${waitSeconds.value} 秒`
    case 'connecting': return lease.value ? `连接中 · ${waitSeconds.value} 秒` : '准备中'
    case 'live': case 'recording': return `试穿中 · ${duration(remaining.value)}`
    case 'stopping': return '正在结束'
    default: return cap.value ? `今日剩余 ${duration(remaining.value)}` : '实时试穿'
  }
})
/**
 * 手机顶栏：状态只用一盏灯（点一下看文字），时间单独显示在正中，只在计时或等待时出现。
 * 灯：off 未开相机、preview 本地预览不计费、wait 连接/排队/轮到你、live 试穿计费中、rec 录像中、error 出错、stopping 正在结束。
 */
const light = computed(() => {
  if (notice.value === 'error') return 'error'
  switch (phase.value) {
    case 'recording': return 'rec'
    case 'live': return 'live'
    case 'queued': case 'offered': case 'connecting': return 'wait'
    case 'stopping': return 'stopping'
    case 'preview': return 'preview'
    default: return 'off'
  }
})
type Timer = { text: string; label: string; tone: 'ok' | 'low' | 'urgent' | 'wait'; fraction: number | null }
const timer = computed<Timer | null>(() => {
  const s = lease.value
  if (phase.value === 'live' || phase.value === 'recording') {
    const left = remaining.value, total = s?.reservedPoints || 0
    return { text: duration(left), label: `本次试穿剩余 ${duration(left)}`, tone: left <= 20 ? 'urgent' : left <= 60 ? 'low' : 'ok', fraction: total > 0 ? Math.min(1, Math.max(0, left / total)) : null }
  }
  if (phase.value === 'queued' || phase.value === 'offered' || phase.value === 'connecting' && s) {
    const label = phase.value === 'queued' ? '排队' : phase.value === 'offered' ? '名额保留' : '连接'
    return { text: `${waitSeconds.value}s`, label: `${label}剩余 ${waitSeconds.value} 秒`, tone: 'wait', fraction: null }
  }
  return null
})
const chosenOutfit = computed(() => outfits.value.find(o => o.id === selectedOutfit.value))
const chosenLook = computed(() => { const s = selected.value.find(i => i.type === 'LOOK'); return s ? looks.value.find(l => l.id === s.id) : undefined })
const canUseLatest = computed(() => /确认使用最新|成品.*改变|衣物已经更新/.test(error.value))
const selectionTitle = computed(() => chosenOutfit.value?.name || (hasLook(selected.value) ? selectionName(selected.value[0]) : selected.value.length ? `${selected.value.length} 件试穿衣物` : '选择衣物或搭配'))
const selectionSummary = computed(() => selected.value.map(selectionName).join('、'))
const captureImage = computed(() => media.value.find(m => m.type === 'PHOTO' && m.state === 'READY'))
// 拍摄引导按已选衣物算：选了位置用选的，否则用上次准备时的分类；不必等到开始。
const autoRole = (id: string) => prepared.value?.items.find(i => i.id === id)?.wearingRole || garments.value.find(g => g.id === id)?.wearingRole || lookRoleOf(id)
const lookRoleOf = (id: string) => { const look = looks.value.find(l => l.id === id); return look ? lookRole(look.coverage) : undefined }
const selectedRoles = computed(() => selected.value.map(s => ({ wearingRole: s.role || autoRole(s.id) })))
// 本地姿态检查（docs/design/2026-11-03-实时试穿本地姿态检查设计.md）：关键点只在本页使用，不上传、不保存。
const poseCheck = ref<FrameCheck | null>(null), absence = ref<Absence>({ state: 'ok' })
const steady = new SteadyCheck(), away = new AbsenceWatch()
let sampler: PoseSampler | undefined, poseTimer = 0
const poseStatus = ref<PoseStatus | null>(null)
function startPose() {
  if (sampler || disposed) return
  sampler = new PoseSampler(() => camera?.localVideo)
  sampler.onUnavailable = () => { sampler = undefined; poseCheck.value = null }
  sampler.onStatus = status => { if (!disposed) poseStatus.value = status }
  sampler.onPoints = (points, at) => {
    lastPoints = points
    if (followPose.value) followFrame(points, at)
    if (phase.value === 'preview') {
      poseCheck.value = steady.update(checkFrame(points, selectedRoles.value.map(r => r.wearingRole)), at)
      lit.value = coverage(points, guideParts.value); voteFar(isFar(points, scope.value)); speakGuide()
      return
    }
    if (!generating.value) return
    absence.value = away.update(present(points), at)
    if (absence.value.state === 'stop') {
      away.reset(); absence.value = { state: 'ok' }
      error.value = '画面里一直没有人，已自动结束试穿，以免继续计时。'
      void stop()
    }
  }
  sampler.start()
}
function stopPose() { clearTimeout(poseTimer); poseTimer = 0; sampler?.close(); sampler = undefined; poseStatus.value = null; steady.reset(); away.reset(); poseCheck.value = null; absence.value = { state: 'ok' }; lit.value = []; far.value = false; farStreak = 0; lastPoints = []; hold.reset(); followMatched.value = false; hush() }
// 跟着摆（server 设计 2026-11-22 6.3）：预设动作画成线框，本地姿态识别算吻合度；摆好了出声并提示一次，不自动拍照。
// 关节点和吻合度只在本页使用，不上报、不发给实时试穿，动作也不进试穿提示词。
const followPoses = ref<Pose[]>([]), followOpen = ref(false), followId = ref<string | null>(null), followMatched = ref(false)
const followPose = computed(() => followOpen.value ? followPoses.value.find(p => p.id === followId.value) ?? null : null)
const hold = new PoseHold()
let followReported = false
async function loadFollowPoses() {
  try { const catalog = await platformRequest<PoseCatalog>('/api/ootd/poses'); if (!disposed) followPoses.value = catalog.presets.filter(p => followable(p.keypoints)) }
  catch { /* 没有动作可跟时不显示按钮，不影响试穿。 */ }
}
function toggleFollow() {
  followOpen.value = !followOpen.value; hold.reset(); followMatched.value = false
  if (followOpen.value && !followId.value) followId.value = followPoses.value[0]?.id ?? null
  void nextTick(measure)
}
function chooseFollow(id: string) { followId.value = id; hold.reset(); followMatched.value = false }
function followFrame(points: Point[], at: number) {
  const ratio = sizes.value.local || aspectOf(aspect.value)!.ratio
  const state = hold.update(matchScore(followPose.value!.keypoints, points, ratio), at)
  followMatched.value = state.matched
  if (!state.justMatched) return
  playSound('success'); navigator.vibrate?.(14)
  message.success('摆好了，可以拍一张')
  if (!followReported) { followReported = true; track('try_live_follow', { result: 'matched' }) }
}
// 线框跟着主画面：主画面是前置镜头的本地预览时镜像；试穿画面（服务端生成）不镜像。
const followBox = computed(() => overlayBox(stageBox.value, mainRatio.value, fit.value))
const followMirror = computed(() => front.value && (!showsResult.value || swapped.value))
const followStatus = computed(() => poseStatus.value?.state === 'unavailable' ? '这台设备认不出姿势，线框仅供参考' : !poseStatus.value || poseStatus.value.state === 'loading' ? '姿势识别加载中' : '')
// 取景引导（2026-11-19 启动动效与取景引导设计）：按设备、前后摄、横竖屏和所选部位给一句话，部位刻度只列需要的部位。
const front = ref(true), coarse = ref(window.matchMedia('(pointer: coarse)').matches), portrait = ref(window.matchMedia('(orientation: portrait)').matches)
const setup = computed<Setup>(() => ({ device: (coarse.value ? (narrow.value ? 'phone' : 'tablet') : 'desktop') as Device, front: front.value, portrait: portrait.value }))
const guideParts = computed(() => partsFor(selectedRoles.value.map(r => r.wearingRole)))
const scope = computed(() => scopeOf(guideParts.value))
const lit = ref<ReturnType<typeof coverage>>([]), far = ref(false)
let lastPoints: Point[] = [], farStreak = 0
/** 远近要连续三次识别一致才切换，人前后晃时大字不来回跳。 */
function voteFar(next: boolean) { if (next === far.value) { farStreak = 0; return } if (++farStreak >= 3) { far.value = next; farStreak = 0 } }
const showGuide = computed(() => phase.value === 'preview' && selected.value.length > 0 && !error.value && !clean.value && !followPose.value)
const line = computed(() => guideLine(poseCheck.value, setup.value, scope.value))
const guideReady = computed(() => showGuide.value && poseCheck.value?.status === 'ready')
/** 刻度没识别过时全部按未点亮显示，选的衣物变了也跟着换。 */
const guideMarks = computed(() => guideParts.value.map(part => lit.value.find(l => l.part === part) ?? { part, label: PART_LABEL[part], on: false }))
const bigText = computed(() => showGuide.value && far.value ? line.value.text : '')
const gate = new VoiceGate()
function speakGuide() { if (!voiceOn.value || !showGuide.value) return; const text = gate.next(line.value.text, performance.now()); if (text) say(text) }
function toggleVoice() {
  const on = !voiceChosen.value
  setVoice(on)
  if (on && !soundEnabled.value) { toggleSound(); message.info('语音提示跟随音效，已同时打开音效。') }
  if (on) { gate.reset(); speakGuide() }
}
/**
 * 姿态识别文件约 19 MB：本地画面出现后再空闲 2 秒才加载；正在连接试穿时等试穿画面出来，
 * 不和上传参考图、建立实时连接抢带宽（2026-11-06 加载提速设计 §3.4）。
 */
function schedulePose() {
  clearTimeout(poseTimer)
  const later = (ms: number) => { poseTimer = window.setTimeout(tryStartPose, ms) }
  const video = camera?.localVideo
  if (video && video.readyState < 2) video.addEventListener('loadeddata', () => later(2000), { once: true })
  else later(2000)
}
function tryStartPose() {
  poseTimer = 0
  if (disposed || !cameraReady.value || sampler) return
  if (live.value && !frameReady.value) { poseTimer = window.setTimeout(tryStartPose, 1000); return }
  startPose()
}
// 本机网络检查（§3.5）：只在本页显示，不上传。30 秒内不重复测；较差时只提示一次，不阻止操作。
const networkProbe = ref<NetworkProbe | null>(null), probing = ref(false)
let networkWarned = false
async function checkNetwork(force = false) {
  if (probing.value || (!force && networkProbe.value && Date.now() - networkProbe.value.at < 30_000)) return
  probing.value = true
  try {
    const probe = await probeNetwork(apiUrl('/api/health'))
    if (disposed) return
    networkProbe.value = probe
    if ((probe.level === 'poor' || probe.level === 'offline') && !networkWarned) {
      networkWarned = true
      message.warning({ content: probe.level === 'offline' ? '暂时连不上服务器，请检查网络后再试。' : `当前网络较慢（${describeProbe(probe)}），打开相机和试穿可能卡顿，建议换到更稳定的网络。`, duration: 6 })
    }
  } finally { probing.value = false }
}
/** 空闲时预先下载实时 SDK 与声网引擎（x2.1 固定使用），点“打开相机”时不用再等；不建客户端、不申请摄像头（§3.3）。 */
let warmed = false
function prewarmSdk() {
  if (warmed || saveData() || !cap.value?.enabled || !cap.value.ready) return
  warmed = true
  const run = () => { if (disposed) return; void import('@xmaxai/web-sdk').catch(() => {}); void import('agora-rtc-sdk-ng').catch(() => {}) }
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number }).requestIdleCallback
  if (idle) idle(run, { timeout: 4000 }); else window.setTimeout(run, 1500)
}
const networkText = computed(() => networkProbe.value ? describeProbe(networkProbe.value) : probing.value ? '检测中…' : '尚未检测')
const liveNetworkText = computed(() => {
  void now.value
  if (!live.value || !camera) return ''
  const d = camera.diagnostic, parts = [] as string[]
  if (d.uplink) parts.push(`上行 ${sdkQualityLabel[d.uplink] || d.uplink}`)
  if (d.downlink) parts.push(`下行 ${sdkQualityLabel[d.downlink] || d.downlink}`)
  return parts.length ? parts.join(' · ') : '等待实时连接回报…'
})
/** 实际收到的分辨率优先读播放器，码率和丢包来自实时媒体统计。 */
const qualityRows = computed(() => {
  void now.value
  if (!camera || !cameraReady.value) return [] as { label: string; text: string }[]
  const rows = [{ label: '本地相机', text: describeStream(camera.previewStats) || '等待相机画面…' }]
  if (live.value) {
    if (lease.value?.vendor !== 'DECART') rows.push({ label: '实际上传', text: describeStream(camera.uplinkStats) || '等待统计…' })
    rows.push({ label: '实际收到', text: describeStream(camera.receivedStats) || '等待试穿画面…' })
  }
  return rows
})
const qualityOptions = [{ label: '最高', level: 1 }, { label: '均衡', level: 2 }, { label: '省流', level: 4 }] as const
const qualityTargetLabels = ['最高', '均衡', '较省流', '省流', '最低']
const canAdjustQuality = computed(() => generating.value && lease.value?.vendor !== 'DECART')
const qualityTarget = computed(() => {
  void now.value
  return canAdjustQuality.value ? camera?.resultQualityLevel : undefined
})
const qualityTargetLabel = computed(() => qualityTarget.value === undefined ? '等待回报…' : qualityTargetLabels[qualityTarget.value - 1])
const qualityPending = ref<(typeof qualityOptions)[number]['level']>()
const qualityError = ref('')
watch(canAdjustQuality, () => { qualityPending.value = undefined; qualityError.value = '' })
async function setResultQuality(level: (typeof qualityOptions)[number]['level']) {
  if (!canAdjustQuality.value || !camera || qualityPending.value !== undefined) return
  const id = lease.value?.id
  const current = () => !disposed && canAdjustQuality.value && lease.value?.id === id
  qualityError.value = ''; qualityPending.value = level
  try { await camera.setResultQualityLevel(level) }
  catch { if (current()) qualityError.value = '暂时没能切换画质，请再试一次。' }
  finally { if (current()) qualityPending.value = undefined }
}
const liveLevel = computed(() => {
  void now.value
  const d = live.value && camera ? camera.diagnostic : undefined
  const worst = [d?.uplink, d?.downlink].filter(Boolean) as string[]
  if (worst.some(q => ['Bad', 'VeryBad', 'Down'].includes(q))) return 'poor'
  if (worst.some(q => q === 'Poor')) return 'fair'
  return worst.length ? 'good' : ''
})
const healthLevel = computed(() => liveLevel.value || networkProbe.value?.level || 'unknown')
const poseText = computed(() => {
  void now.value
  const status = poseStatus.value
  if (!status) return cameraReady.value ? '等画面稳定后加载' : '打开相机后加载'
  if (status.state === 'loading') return `加载中（已等待 ${Math.round((performance.now() - status.since) / 1000)} 秒，首次约 19 MB）`
  if (status.state === 'unavailable') return `不可用：${poseFailureLabel[status.reason]}，不影响试穿`
  const parts = [`已就绪 · ${status.delegate}`]
  if (status.inferenceMs !== null) parts.push(`每帧 ${Math.round(status.inferenceMs)} ms`)
  parts.push(`每秒 ${status.perSecond} 次`)
  if (status.loadMs) parts.push(`加载用时 ${(status.loadMs / 1000).toFixed(1)} 秒`)
  return parts.join(' · ')
})
// 简洁模式：一键收起衣物栏、提示、模式切换等，只留快门、结束和必要的警告；记在本机。
const clean = ref((() => { try { return localStorage.getItem('yuda.tryon.clean') === '1' } catch { return false } })())
function toggleClean() { clean.value = !clean.value; try { localStorage.setItem('yuda.tryon.clean', clean.value ? '1' : '0') } catch { /* 只是偏好 */ } void nextTick(measure) }
const moreOpen = ref(false)
function fromMore(action: () => unknown) { moreOpen.value = false; void action() }
function stillHere() { away.snooze(performance.now()); absence.value = { state: 'ok' } }
const startHint = computed(() => {
  if (!cap.value?.enabled) return '由管理员开通实时试穿，已有结果仍可在历史中查看。'
  if (preparing.value) return '正在核对这套搭配的成品图片，选好后不会自动开始计费。'
  if (busyPhase.value) return busyPhase.value
  if (generating.value && !selected.value.length) return '已取消全部衣物：画面仍是上一套，仍在计时。选新衣物会自动换上，不用了请结束试穿。'
  if (generating.value) return '正在消耗试穿额度。选衣期间也会计时，可随时停止。'
  if (queued.value) return '排队不计费，轮到你时需要再次点击开始。'
  if (offered.value) return '名额已保留，点击开始后连接实时服务。'
  if (live.value) return `正在等待试穿画面，请保持人在画面中。${timingNotice.value}`
  if (tierNotice.value) return tierNotice.value
  if (!selected.value.length) return '先选一套搭配或几件衣物，再打开相机。'
  if (!cameraReady.value) return '衣物已选好。打开相机先看本地预览，不消耗额度。'
  return `${showGuide.value ? '本地预览不计时。' : framingHint(selectedRoles.value)}${timingNotice.value}`
})
const intent = computed(() => shutterIntent(phase.value, captureMode.value, selected.value.length > 0, tierReady.value && !preparing.value && !checkingSession.value))
const shutterLabel = computed(() => ({ disabled: tierNotice.value || '暂不可开始', open: '打开相机预览', pick: '选择试穿衣物', start: '开始试穿', accept: `开始试穿，还剩 ${waitSeconds.value} 秒`, cancel: queued.value ? '取消排队' : '取消连接', wait: '正在结束', photo: '拍下试穿效果', record: '开始录像', 'stop-record': '结束录像' }[intent.value]))
const shutterText = computed(() => intent.value === 'start' ? '开始' : intent.value === 'accept' ? String(waitSeconds.value) : undefined)
const shutterProgress = computed(() => {
  if (intent.value === 'stop-record') return recordingSeconds.value / (cap.value?.limits.recordingSeconds || 60)
  if (intent.value === 'accept') return waitSeconds.value / (cap.value?.limits.offerSeconds || 10)
  if (intent.value === 'cancel' && phase.value === 'connecting') return (stepIndex.value + 0.5) / CONNECT_STEPS.length
  return undefined
})
const stepIndex = computed(() => connectStep(startupStage.value))
const notice = computed(() => {
  if (error.value && !picker.value) return 'error'
  if (phase.value === 'connecting' || phase.value === 'queued' || phase.value === 'stopping' || phase.value === 'offered') return phase.value
  return 'hint'
})
const narrow = ref(window.matchMedia(CAMERA_LAYOUT_QUERY).matches)
const aspect = ref<AspectValue>(readAspect()), fitChoice = ref<Fit | null>(null), area = ref<Box>({ width: 0, height: 0 }), fullscreen = ref(false)
const sizes = ref<{ local?: number; remote?: number }>({})
const dockBox = ref({ top: 72, bottom: 16, right: 12 })
const pipOpen = ref(true), swapped = ref(false), corner = ref<Corner>('top-right'), dragPosition = ref<{ x: number; y: number } | null>(null)
const revealing = ref(false), flipping = ref(false), freezing = ref(false), flashKey = ref(0), bumpKey = ref(0), fly = ref<{ url: string; x: number; y: number } | null>(null)
const showsResult = computed(() => phase.value === 'live' || phase.value === 'recording')
/** “穿上”扫光从肩扫到脚：用开始前最后一次识别到的身体范围，认不出时扫整块画面。 */
const sweepStyle = ref<Record<string, string>>({})
function placeSweep() {
  const span = bodySpan(lastPoints), box = stageBox.value
  if (!span || box.height <= 0) { sweepStyle.value = {}; return }
  const clamp = (v: number) => Math.min(box.height, Math.max(0, v))
  const top = clamp(projectY(span.top, mainRatio.value, box, fit.value)), bottom = clamp(projectY(span.bottom, mainRatio.value, box, fit.value))
  sweepStyle.value = bottom - top > 80 ? { '--sweep-top': `${top}px`, '--sweep-height': `${bottom - top}px` } : {}
}
const mainRatio = computed(() => (showsResult.value ? sizes.value.remote : sizes.value.local) || sizes.value.local || aspectOf(aspect.value)!.ratio)
const pipRatio = computed(() => (swapped.value ? sizes.value.remote : sizes.value.local) || mainRatio.value)
// 舞台始终顶满可用区域：画幅与舞台接近时铺满，差得多时完整显示，可随时切换。
const stageBox = computed(() => area.value)
const fit = computed<Fit>(() => fitChoice.value || autoFit(stageBox.value.width, stageBox.value.height, mainRatio.value))
const railOpen = ref(readRail())
const railShown = computed(() => !narrow.value && Boolean(cap.value?.enabled) && !loading.value)
const pipBox = computed(() => pipSize(stageBox.value, pipRatio.value, narrow.value))
const pipInsets = computed<Insets>(() => ({ top: dockBox.value.top, right: dockBox.value.right, bottom: dockBox.value.bottom, left: railShown.value && railOpen.value && !clean.value ? 200 : 12 }))
const pipPoint = computed(() => dragPosition.value || cornerPosition(corner.value, stageBox.value, pipBox.value, pipInsets.value))
const stageStyle = computed(() => ({
  '--pip-x': `${pipPoint.value.x}px`, '--pip-y': `${pipPoint.value.y}px`, '--pip-w': `${pipBox.value.width}px`, '--pip-h': `${pipBox.value.height}px`,
}))
function readRail() { try { return localStorage.getItem('yuda.tryon.rail') !== '0' } catch { return true } }
function setRail(open: boolean) { railOpen.value = open; try { localStorage.setItem('yuda.tryon.rail', open ? '1' : '0') } catch { /* 只是偏好 */ } }
const aspectOptions = ASPECTS.map(a => a.value)
function readAspect(): AspectValue {
  try { const saved = localStorage.getItem(`yuda.tryon.aspect.${narrow.value ? 'camera' : 'wide'}`); if (saved && aspectOf(saved)) return saved as AspectValue } catch { /* 浏览器可能禁用存储 */ }
  return defaultAspect(narrow.value)
}
function saveAspect(value: AspectValue) { try { localStorage.setItem(`yuda.tryon.aspect.${narrow.value ? 'camera' : 'wide'}`, value) } catch { /* 只是偏好 */ } }
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
// 浏览器全屏只显示全屏元素内部，弹层必须挂在里面。
const popupHost = () => body.value || document.body
function pressShutter() {
  switch (intent.value) {
    case 'open': void openCamera(); break
    case 'pick': picker.value = true; break
    case 'start': case 'accept': void begin(); break
    case 'cancel': void stop(); break
    case 'photo': void takePhoto(); break
    case 'record': void record(); break
    case 'stop-record': void finishRecording(); break
  }
}
async function changeAspect(value: string | number) {
  const next = aspectOf(String(value))
  if (!next || next.value === aspect.value || live.value || busy.value) return
  const before = aspect.value
  aspect.value = next.value; fitChoice.value = null; sizes.value = {}
  try { await camera?.setAspect(presetOf(next.value)); saveAspect(next.value) }
  catch (e) { aspect.value = before; fail(e) }
}
function toggleFit() { fitChoice.value = fit.value === 'cover' ? 'contain' : 'cover' }
function togglePip() { pipOpen.value = !pipOpen.value; if (!pipOpen.value) swapped.value = false }
async function toggleFullscreen() {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await body.value?.requestFullscreen?.() } catch { /* 全屏只是增强 */ }
}
function leaveFullscreen() { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}) }
function measure() {
  if (stageArea.value) area.value = { width: stageArea.value.clientWidth, height: stageArea.value.clientHeight }
  const box = stage.value?.getBoundingClientRect(), bar = topbar.value?.getBoundingClientRect(), controls = dock.value?.getBoundingClientRect()
  if (!box || !bar || !controls) return
  // 手机横屏时控件在右侧，小窗避开右栏而不是底部。
  const beside = controls.height > box.height * 0.7
  dockBox.value = { top: Math.round(bar.bottom - box.top) + 4, bottom: beside ? 12 : Math.round(box.bottom - controls.top) + 8, right: beside ? Math.round(box.right - controls.left) + 8 : 12 }
}
let drag: { id: number; offsetX: number; offsetY: number; startX: number; startY: number; moved: boolean } | undefined, skipClick = false
function pipDown(event: PointerEvent) {
  const point = pipPoint.value
  drag = { id: event.pointerId, offsetX: event.clientX - point.x, offsetY: event.clientY - point.y, startX: event.clientX, startY: event.clientY, moved: false }
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}
function pipMove(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) return
  drag.moved = true
  const x = Math.min(stageBox.value.width - pipBox.value.width, Math.max(0, event.clientX - drag.offsetX))
  const y = Math.min(stageBox.value.height - pipBox.value.height, Math.max(0, event.clientY - drag.offsetY))
  dragPosition.value = { x, y }
}
function pipUp(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  if (drag.moved && dragPosition.value) { corner.value = nearestCorner(dragPosition.value.x, dragPosition.value.y, stageBox.value, pipBox.value); skipClick = true }
  drag = undefined; dragPosition.value = null
}
function pipClick() { if (skipClick) { skipClick = false; return } swapped.value = !swapped.value }
let gesture: { x: number; y: number } | undefined, lastTap = 0
function gestureDown(event: PointerEvent) { gesture = { x: event.clientX, y: event.clientY } }
function gestureUp(event: PointerEvent) {
  if (!gesture) return
  const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y, swipe = swipeDirection(dx, dy); gesture = undefined
  if (swipe) {
    // 正在试精选时，左右滑动换同一分类的下一套 / 上一套；其他时候照旧切换拍照和录像。
    if (chosenLook.value) { swipeLook(swipe === 'left' ? 'next' : 'prev'); return }
    if (!recording.value && !recordingBusy.value) captureMode.value = swipe === 'left' ? '录像' : '拍照'
    return
  }
  if (Math.hypot(dx, dy) > 12) return
  const at = performance.now()
  if (at - lastTap < 300) { lastTap = 0; toggleFit() } else lastTap = at
}
let swipeTipShown = false
function swipeLook(direction: 'next' | 'prev') {
  const current = chosenLook.value
  if (!current || busy.value || preparing.value || reclaiming.value || queued.value || offered.value) return
  const next = neighborLook(looks.value, current.id, direction)
  if (!next) return
  error.value = ''; pendingOutfit.value = null; selectedOutfit.value = null
  selected.value = [{ type: 'LOOK', id: next.id }]
  clearTimeout(rebuildTimer)
  if (generating.value) {
    rebuildTimer = window.setTimeout(() => { void rebuild() }, 300)
    if (!swipeTipShown && !readSwipeTip()) { swipeTipShown = true; saveSwipeTip(); message.info({ content: '换衣不会暂停计时', duration: 3 }) }
  } else prepared.value = null
  message.info({ content: next.name, duration: 1.2, key: 'look-swipe' })
}
function readSwipeTip() { try { return localStorage.getItem(SWIPE_TIP_KEY) === '1' } catch { return false } }
function saveSwipeTip() { try { localStorage.setItem(SWIPE_TIP_KEY, '1') } catch { /* 只是提示，存不了就每次进页面最多说一次 */ } }
function freezeLastFrame() {
  // 结束时把最后一帧留在画面上淡出，原画回到全屏时不闪黑。
  const video = camera?.video, canvas = freezeCanvas.value
  if (!video || !canvas || disposed || calm() || swapped.value) return
  try { const size = frameCanvas(video); canvas.width = size.width; canvas.height = size.height; canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height); freezing.value = true } catch { /* 没有可冻结的画面时直接切回 */ }
}
function flyToHistory(blob: Blob) {
  const box = stage.value?.getBoundingClientRect(), target = historySlot.value?.getBoundingClientRect()
  if (!box || !target || calm()) return
  fly.value = { url: URL.createObjectURL(blob), x: target.left + target.width / 2 - box.left - box.width / 2, y: target.top + target.height / 2 - box.top - box.height / 2 }
}
function flyDone() { if (fly.value) URL.revokeObjectURL(fly.value.url); fly.value = null; bumpKey.value++ }
const pickerProps = computed(() => ({ garments: garments.value, outfits: outfits.value, selected: selected.value, temporary: temporary.value, looks: looks.value, lookCategories: lookCategories.value,
  blocked: queued.value || offered.value || reclaiming.value || busy.value, busyId: selectingOutfit.value, selectedOutfit: selectedOutfit.value,
  garmentsLoading: garmentsLoading.value, outfitsLoading: outfitsLoading.value, looksLoading: looksLoading.value,
  uploading: uploading.value, uploadPhase: uploadPhase.value, error: error.value, canUseLatest: canUseLatest.value, chooseUpload,
  autoRoles: Object.fromEntries(selected.value.map(s => [s.id, autoRole(s.id)])) }))
function applyPrepared(p: Prepared) {
  const chosen = new Map(selected.value.map(s => [s.id, s.role]))
  // 用户选过的位置跟着组合走；临时衣物没有分类可推，沿用服务端记下的位置（例如从历史再次试穿）。
  prepared.value = p; selected.value = p.items.map(i => ({ type: i.type, id: i.id, revision: i.revision, assetId: i.assetId, role: chosen.get(i.id) ?? (i.type === 'TEMPORARY' && i.wearingRole !== 'OTHER' ? i.wearingRole || undefined : undefined) }))
}
const selectionName = (s: Selection) => s.type === 'TEMPORARY' ? '自定义衣物' : s.type === 'LOOK' ? looks.value.find(l => l.id === s.id)?.name || prepared.value?.items.find(g => g.id === s.id)?.name || '精选整套' : garments.value.find(g => g.id === s.id)?.name || prepared.value?.items.find(g => g.id === s.id)?.name || '衣物'
const selectedChips = computed<SelectedChip[]>(() => selected.value.map(s => {
  const garment = s.type === 'GARMENT' ? garments.value.find(g => g.id === s.id) : undefined
  const temp = s.type === 'TEMPORARY' ? temporary.value.find(t => t.id === s.id) : undefined
  const look = s.type === 'LOOK' ? looks.value.find(l => l.id === s.id) : undefined
  return { id: s.id, name: selectionName(s), image: garment ? thumbUrl(garment.imageUrl, 160) : temp ? mediaUrl(temp.imageUrl) : look ? mediaUrl(look.thumbUrl) : undefined, selection: s }
}))
const billing = useBillingStore()
function fail(cause: unknown) {
  startTiming.finish('FAILED'); startedAtMs.value = 0
  if (disposed) return
  error.value = cause instanceof Error ? cause.message : '操作暂时未完成，请稍后再试。'
  if ((cause as { code?: string })?.code === 'TRYON_QUOTA_EXCEEDED' && tierPaid.value) {
    const tier = selectedTier.value
    void billing.refresh().then(() => { if (!disposed && selectedTier.value === tier && billing.realtime?.enabled) billing.purchase = 'tryon' })
  }
}
function applyCapabilities(result: Capabilities) {
  const tiers = result.tiers || []
  if (!live.value && (!cap.value || !tiers.some(item => item.tier === selectedTier.value))) {
    const next = tiers.find(item => item.tier === result.selectedTier)?.tier ?? tiers[0]?.tier ?? 'STANDARD'
    if (cap.value && next !== selectedTier.value) message.info(`原先选择的试穿画质已下线，下次将使用${next === 'PREMIUM' ? '高质量' : '标准'}。`)
    selectedTier.value = next
  }
  cap.value = result
}
// 充值到账及外壳定时刷新时，同步正在预览的镜头页。
watch(tryOnAccess, result => { if (cap.value && result && result !== cap.value) applyCapabilities(result) })
// 同一时刻的几次刷新（结束试穿与心跳同时发现会话结束）合并成一个请求。
let refreshing: Promise<void> | undefined
function refresh() {
  refreshing ??= tryOnApi.capabilities().then(result => {
    applyCapabilities(result); setTryOnAccess(result)
  }).finally(() => { refreshing = undefined })
  return refreshing
}
let stripDone = false, stripBusy = false
async function stripMore() {
  if (garmentsLoading.value || stripDone || stripBusy) return
  stripBusy = true
  const before = garments.value.length
  await loadGarments(true)
  stripDone = garments.value.length === before; stripBusy = false
}
async function loadGarments(more = false) {
  try { const page = more ? garmentPage.value + 1 : 1; const request = ++garmentRequest; const rows = await tryOnApi.garments(page, search.value); if (request !== garmentRequest || disposed) return; garments.value = more ? [...garments.value, ...rows] : rows; garmentPage.value = page }
  catch (e) { fail(e) }
}
/** 精选整套一次取一页（最多 60 套），失败时不显示“精选”，不影响其他选择。 */
async function loadLooks() {
  try { const page = await tryOnApi.looks({ size: 60 }); if (disposed) return; looks.value = page.items; lookCategories.value = page.categories }
  catch { looks.value = []; lookCategories.value = [] }
}
async function openCamera() {
  if (!cap.value?.enabled || !host.value || busy.value || stopping) return
  if (savingTier.value) return
  const attempt = action
  busy.value = true; busyPhase.value = '正在打开摄像头，请在浏览器提示中允许访问。'; error.value = ''
  void checkNetwork()
  try {
    if (selectedTier.value === 'PREMIUM' && !await confirmPremium()) return
    if (attempt !== action || disposed || document.hidden || !host.value) return
    camera ??= new TryOnCamera(host.value, () => { if (!finished(lease.value)) { startTiming.finish('OK'); startedAtMs.value = 0; frameReady.value = true; busyPhase.value = ''; void pulse() } }, cause => { fail(cause); if (live.value) void stop(true) }, stage => { startupStage.value = stage; if (live.value) { busyPhase.value = stageLabel[stage]; void pulse() } })
    camera.onSize = (source, width, height) => { sizes.value = { ...sizes.value, [source]: width / height } }
    await camera.setAspect(presetOf(aspect.value))
    if (attempt !== action || disposed || document.hidden) return
    await camera.open(undefined, cap.value.limits.standardModel)
    if (attempt !== action || disposed || document.hidden) { await camera.release(); return }
    cameraReady.value = camera.ready
    if (cameraReady.value) schedulePose()
  } catch (e) { fail(e) } finally { busy.value = false; busyPhase.value = '' }
}
async function build(allowLatest = false) {
  if (!selected.value.length) throw new Error('请先选择至少一件成品衣物或临时衣物。')
  return tryOnApi.prepare(selected.value, undefined, allowLatest)
}
/** 高质量直接读取本站的准备图，避免跨域资源读取失败；标准档沿用原有参考地址。 */
async function uploaded(id: string, p: Prepared): Promise<Prepared> {
  if (lease.value?.vendor === 'DECART') return { ...p, referenceBlob: await platformRequest<Blob>(`/api/tryon/preparations/${encodeURIComponent(p.id)}/image`, 'GET', undefined, undefined, { responseType: 'blob' }) }
  return { ...p, referencePath: (await tryOnApi.upstreamReference(id, p)).referencePath }
}
let queuedSession: Session | undefined
async function connect(s: Session, p: Prepared, attempt: number) {
  if (!camera) throw new Error('请先打开摄像头。')
  const active = () => attempt === action && !disposed && lease.value?.id === s.id && !document.hidden
  busyPhase.value = '正在上传衣服参考图…'
  const ready = await uploaded(s.id, p)
  if (!active()) return
  applyPrepared(ready); busyPhase.value = '正在连接实时服务…'
  if (s.vendor === 'DECART') {
    if (!premiumConsent()) throw new Error('请先同意高质量试穿的数据处理说明。')
    const credential = await tryOnApi.decartToken(s.id)
    if (!active()) return
    const now = Date.now()
    if (s.deadlineAtMs <= now) throw new Error('试穿授权已过期，请重新开始。')
    const queueDeadline = queuedSession?.id === s.id ? queuedSession.deadlineAtMs : now + (cap.value?.limits.queueSeconds ?? 60) * 1000
    const capacityRetryBudgetMs = Math.max(0, Math.min(queueDeadline, s.deadlineAtMs) - now)
    await camera.start(s.id, s.environment, ready, { vendor: 'DECART', credential, renewCredential: () => tryOnApi.decartToken(s.id), capacityRetryBudgetMs })
  } else {
    await camera.start(s.id, s.environment, ready, { vendor: 'XMAX', model: s.model })
  }
}
async function begin() {
  if (checkingSession.value || busy.value || stopping || preparing.value || live.value && !offered.value || savingTier.value) return
  if (!offered.value && !tierReady.value) { error.value = tierNotice.value || '暂不可开始'; return }
  const attempt = ++action; busy.value = true; busyPhase.value = '正在准备所选衣物…'; error.value = ''; startupStage.value = undefined
  try {
    if (!cameraReady.value) throw new Error('请先打开摄像头。')
    if (selectedTier.value === 'PREMIUM') {
      if (!await confirmPremium() || attempt !== action || disposed || document.hidden) return
      if (premiumNetworkNoticeNeeded()) { message.info('高质量需要较好的网络，建议用 Wi-Fi'); savePremiumNetworkNotice() }
    }
    let p: Prepared, s: Session
    if (offered.value && lease.value && prepared.value) { p = prepared.value; startedAtMs.value = startTiming.begin(selectedTier.value); s = await tryOnApi.accept(lease.value.id) }
    else {
      p = await build()
      if (attempt !== action || disposed || document.hidden) return
      applyPrepared(p); busyPhase.value = '正在申请试穿名额…'
      startedAtMs.value = startTiming.begin(selectedTier.value)
      s = await tryOnApi.start(p, crypto.randomUUID(), tierChoices.value.length ? selectedTier.value : undefined)
      track('try_live_start', { source: liveSource(selected.value, Boolean(selectedOutfit.value)) })
    }
    if (attempt !== action || disposed || document.hidden) { emergencyStop(s.id); return }
    if (s.state === 'QUEUED') { queuedSession = s; startTiming.discard(); startedAtMs.value = 0 }
    lease.value = s
    lastPulseAt = Date.now()
    if (s.vendor === 'DECART' && !premiumConsent()) throw new Error('请先同意高质量试穿的数据处理说明。')
    if (s.state === 'RESERVED') await connect(s, p, attempt)
  } catch (e) { if (attempt === action && !disposed) { fail(e); if (lease.value && !finished(lease.value) && !queued.value && !offered.value) await stop(true) } }
  finally { if (attempt === action) { busy.value = false; if (!live.value) busyPhase.value = '' } }
}
let lastPulseAt = 0
const heartbeatLost = '页面与服务器失联超过 20 秒，试穿已结束。请检查网络后重新开始。'
async function pulse() {
  const current = lease.value, attempt = action
  if (!current || finished(current) || document.hidden || disposed || stopping) return
  if (pulseRunning) { pulseAgain = true; return }
  const active = () => !disposed && attempt === action && current.id === lease.value?.id
  pulseRunning = true
  const sentAt = Date.now()
  try {
    const state = reclaiming.value ? await tryOnApi.session(current.id) : await tryOnApi.pulse(current.id, frameReady.value, camera?.diagnostic)
    if (!active() || state.id !== current.id) return
    lastPulseAt = sentAt
    lease.value = state
    if (finished(state)) endingSessionId.value = undefined
    if (state.vendor === 'DECART' && state.state === 'GENERATING') camera?.setDeadline(state.id, state.deadlineAtMs)
    if (finished(state) || ['STOPPING', 'UNKNOWN'].includes(state.state)) {
      startTiming.finish('FAILED'); startedAtMs.value = 0
      const ended = endedMessage(state)
      if (ended) error.value = ended
      frameReady.value = false; void finishRecording(true); await camera?.stop(); await refresh()
    }
  } catch (e) {
    if (active() && !reclaiming.value) {
      if (isTransientRequestFailure(e)) {
        if (Date.now() - lastPulseAt < 20_000) return
        error.value = heartbeatLost
      }
      else if (e instanceof ApiError && e.code === 'TRYON_SESSION_EXPIRED') {
        const reason = current.state === 'WAITING_FRAME' ? 'FIRST_FRAME_TIMEOUT' : current.state === 'CONNECTING' ? 'STARTUP_TIMEOUT' : 'LEASE_EXPIRED'
        error.value = endedMessage({ ...current, reason })
      } else fail(e)
      if (live.value) void stop(true)
    }
  }
  finally { pulseRunning = false; if (pulseAgain) { pulseAgain = false; void pulse() } }
}
/** 服务端结束原因各说各的：时长用完不是连接故障，不能让人去排查网络。 */
function endedMessage(state: Session) {
  const stage = state.diagnostic?.stage || camera?.diagnostic.stage
  switch (state.reason) {
    case 'STARTUP_TIMEOUT': case 'FIRST_FRAME_TIMEOUT': return `${stage ? stageLabel[stage] : '实时连接'}超时，连接已结束。请先排查网络或稍后重试。`
    case 'LEASE_EXPIRED': return state.firstFrame ? '本次预留的试穿时长已用完，连接已结束。今日剩余时长可在顶部查看。' : '试穿授权已过期，连接已结束，请重新开始。'
    case 'CLIENT_HEARTBEAT_TIMEOUT': return heartbeatLost
    case 'GLOBAL_DISABLED': case 'USER_DISABLED': case 'ACCESS_REVOKED': case 'ACCOUNT_DISABLED': return '实时试穿授权已停用，连接已结束。'
    case 'START_FAILED': case 'AUTHORIZATION_FAILED': return '实时服务连接失败，试穿已结束。请稍后重新开始。'
    default: return ''
  }
}
let stopping: Promise<void> | undefined
function stop(interrupted = false): Promise<void> {
  if (stopping) return stopping
  const work = stopNow(interrupted)
  stopping = work.finally(() => { stopping = undefined })
  return stopping
}
async function stopNow(interrupted: boolean) {
  startTiming.finish('CANCELLED'); startedAtMs.value = 0
  action++; busy.value = false; busyPhase.value = ''; frameReady.value = false; startupStage.value = undefined
  const current = lease.value
  if (current && !finished(current)) endingSessionId.value = current.id
  const reportStopFailure = (cause: unknown) => { if (!error.value) fail(cause) }
  const recordingWork = finishRecording(interrupted)
  if (current?.vendor === 'DECART' && !finished(current)) {
    try { await camera?.stop(); const s = await tryOnApi.stop(current.id); if (!disposed && lease.value?.id === s.id) lease.value = s }
    catch (e) { emergencyStop(current.id); reportStopFailure(e) }
    await recordingWork
  } else {
    if (current && !finished(current)) emergencyStop(current.id)
    const work = [recordingWork, camera?.stop()]
    if (current && !finished(current)) work.push(tryOnApi.stop(current.id).then(s => { if (!disposed && lease.value?.id === s.id) lease.value = s }).catch(reportStopFailure))
    await Promise.allSettled(work)
  }
  if (!disposed) { try { await refresh() } catch (e) { reportStopFailure(e) } }
}
function background(event?: Event) {
  if (!document.hidden && event?.type !== 'pagehide') return
  if (lease.value && !finished(lease.value)) {
    if (event) error.value = '页面切到了后台，已结束试穿，以免继续计时。'
    emergencyStop(lease.value.id)
  }
  void stop(true); stopPose(); void camera?.release(); cameraReady.value = false
}
async function rebuild(allowLatest = false) {
  if (!generating.value || !camera || !lease.value) { prepared.value = null; return }
  const before = prepared.value, id = lease.value.id
  try {
    const p = await uploaded(id, await build(allowLatest))
    if (lease.value?.id !== id || !generating.value) return
    if (lease.value.vendor === 'DECART') { await tryOnApi.reference(id, p); if (lease.value?.id === id && generating.value) { try { await camera.change(p) } catch (e) { await stop(true); throw e } applyPrepared(p) } }
    else { await camera.change(p); try { await tryOnApi.reference(id, p); applyPrepared(p) } catch (e) { if (before) await camera.change(before); throw e } }
  } catch (e) { fail(e) }
}
/** 精选与其他选择互斥：换下了什么就轻提示一句。 */
function applyChange(change: SelectionChange) {
  selected.value = change.selected
  const hint = droppedHint(change.dropped)
  if (hint) message.info({ content: hint, duration: 2 })
}
function toggle(item: Selection) {
  if (busy.value || preparing.value || reclaiming.value || queued.value || offered.value) return
  error.value = ''; pendingOutfit.value = null; selectedOutfit.value = null
  applyChange(toggleSelection(selected.value, item))
  clearTimeout(rebuildTimer)
  if (generating.value) {
    // 全部取消时不结束试穿：画面保持上一套，提示仍在计时，等用户选新衣物或自己结束。
    if (selected.value.length) rebuildTimer = window.setTimeout(() => { void rebuild() }, 300)
  } else prepared.value = null
}
function clearSelection() {
  if (busy.value || preparing.value || reclaiming.value || queued.value || offered.value || !selected.value.length) return
  clearTimeout(rebuildTimer); error.value = ''; pendingOutfit.value = null; selectedOutfit.value = null; selected.value = []
  if (!generating.value) prepared.value = null
}
function setRole(id: string, role: string | undefined) {
  if (busy.value || preparing.value || reclaiming.value || queued.value || offered.value) return
  selected.value = selected.value.map(s => s.id === id ? { ...s, role } : s)
  temporary.value = temporary.value.map(t => t.id === id ? { ...t, role } : t)
  clearTimeout(rebuildTimer)
  if (generating.value) rebuildTimer = window.setTimeout(() => { void rebuild() }, 300)
  else prepared.value = null
}
async function closeCamera() {
  // 关相机先结束付费连接，再释放摄像头；已选衣物保留，可随时重新打开。
  if (busy.value || recordingBusy.value) return
  if (live.value) await stop()
  stopPose(); await camera?.release(); cameraReady.value = false; frameReady.value = false; fitChoice.value = null; sizes.value = {}
}
async function selectOutfit(id: string, allowLatest = false, initial = false) {
  if ((!initial && (busy.value || reclaiming.value)) || preparing.value || queued.value || offered.value) return
  preparing.value = true; selectingOutfit.value = id; pendingOutfit.value = id; error.value = ''
  const before = prepared.value
  try {
    let p = await tryOnApi.prepare([], id, allowLatest)
    if (disposed) return
    if (generating.value && camera && lease.value) {
      const current = lease.value
      p = await uploaded(current.id, p)
      if (lease.value?.id !== current.id || !generating.value) return
      if (current.vendor === 'DECART') { await tryOnApi.reference(current.id, p); if (lease.value?.id !== current.id || !generating.value) return; try { await camera.change(p) } catch (e) { await stop(true); throw e } }
      else { await camera.change(p); try { await tryOnApi.reference(current.id, p) } catch (e) { if (before) await camera.change(before); throw e } }
    }
    const hadLook = hasLook(selected.value)
    applyPrepared(p); selectedOutfit.value = id; pendingOutfit.value = null
    message.success(`${hadLook ? '已换下精选整套，' : ''}已选择「${outfits.value.find(o => o.id === id)?.name || '搭配'}」，共 ${p.items.length} 件。`)
  } catch (e) { fail(e) } finally { preparing.value = false; selectingOutfit.value = null }
}
// 选图后就在本机开始缩小（§3.1），用户选穿戴位置时压缩已在进行；入柜流程仍交原文件。
let shrinking: { file: File; job: Promise<Shrunk> } | undefined
async function chooseUpload(file: File) {
  leaveFullscreen(); await stop(); importRole.value = undefined; importWhere.value = 'auto'; importChoice.value = file; shrinking = { file, job: shrinkImage(file) }
  setImportPreview(file); warmIntake(); return false
}
// 弹窗一打开就预热“收进衣柜”要用的代码块，点下去只剩路由跳转。失败不影响任何操作，跳转时会再加载。
let intakeWarmed = false
function warmIntake() {
  if (intakeWarmed) return
  intakeWarmed = true
  void import('./AddGarmentPage.vue').catch(() => { intakeWarmed = false })
  void import('../tryon/intake').catch(() => {})
}
// 弹窗里的缩略图：本机预览，关闭弹窗即释放；浏览器显示不了（例如部分 HEIC）就不显示。
const importPreview = ref(''), importPreviewBroken = ref(false)
function setImportPreview(file: File | null) {
  if (importPreview.value) URL.revokeObjectURL(importPreview.value)
  importPreview.value = file ? URL.createObjectURL(file) : ''; importPreviewBroken.value = false
}
function closeImport() { if (uploading.value) return; importChoice.value = null; shrinking = undefined; setImportPreview(null) }
function chooseWhere(value: unknown) { importWhere.value = value === 'pick' ? 'pick' : 'auto'; if (importWhere.value === 'auto') importRole.value = undefined }
async function uploadTemporary() {
  // 位置默认“自动”：不传 role，服务端按 OTHER 处理，提示词用“穿在它原本的位置”。
  const file = importChoice.value, role = importWhere.value === 'pick' ? importRole.value : undefined; if (!file || uploading.value) return
  uploading.value = true; importError.value = ''; uploadPhase.value = '正在压缩…'
  try {
    const shrunk = await (shrinking?.file === file ? shrinking.job : shrinkImage(file)); shrinking = undefined
    uploadPhase.value = `正在上传 ${formatBytes(shrunk.after)}…`
    const item = await tryOnApi.upload(shrunk.file); temporary.value.push({ ...item, role }); applyChange(addSelection(selected.value, { type: 'TEMPORARY', id: item.id, role })); prepared.value = null
    importChoice.value = null; setImportPreview(null)
  }
  catch (e) { playSound('error'); importError.value = e instanceof Error ? e.message : '没有传上去，可以再试一次。' } finally { uploading.value = false; uploadPhase.value = '' }
}
async function importGarment() {
  const file = importChoice.value; if (!file) return
  // Explicit intake handoff, consumed once by the existing upload page. No garment/model call before this choice.
  const { setTryOnIntake } = await import('../tryon/intake')
  setTryOnIntake(file); importChoice.value = null; shrinking = undefined; setImportPreview(null); await router.push('/add?from=tryon')
}
/** 原生应用里下载链接会把整个页面带走：读出文件交给系统分享面板（可存到相册）。网页照旧走链接。 */
function saveInApp(event: MouseEvent, item: Media) {
  if (!isNative()) return
  event.preventDefault()
  const ext = item.mimeType.split('/')[1]?.split(';')[0] || (item.type === 'VIDEO' ? 'mp4' : 'png')
  void saveImageWithNotice(mediaUrl(item.downloadUrl), `yuda-tryon-${item.id.slice(0, 8)}.${ext}`, text => message.error(text))
}
async function takePhoto() {
  if (!generating.value || !camera?.video || !lease.value) return
  flashKey.value++; playSound('tick'); haptic('medium', 12)
  try { const blob = await photo(camera.video); flyToHistory(blob); const item = await tryOnApi.photo(lease.value.id, blob); media.value.unshift(item); message.success('照片已保存到当前账号。') } catch (e) { fail(e) }
}
async function record(withoutAudio = false) {
  if (!generating.value || !camera?.video || !lease.value || !cap.value || recordingBusy.value || recording.value) return
  recordingBusy.value = true; recordingError.value = ''; let mic: MediaStream | undefined
  try {
    if (!withoutAudio) {
      try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }) }
      catch (e) { microphoneError.value = e instanceof Error ? e.message : '麦克风权限未获得。'; silentChoice.value = true; return }
    }
    if (!generating.value || document.hidden || disposed) { mic?.getTracks().forEach(t => t.stop()); return }
    const track = mic?.getAudioTracks()[0]
    if (track) track.onended = () => { recordingError.value = '麦克风已断开，已结束当前片段。'; void finishRecording(true) }
    const next = await startRecording(camera.video, lease.value.id, cap.value.limits, mic,
      (seconds, bytes) => { recordingSeconds.value = seconds; uploadedBytes.value = bytes },
      () => { void finishRecording() },
      e => { recordingError.value = e.message; void finishRecording(true) })
    if (disposed || document.hidden || !generating.value) { await next.stop(true); return }
    recorder = next; recording.value = true
  } catch (e) { mic?.getTracks().forEach(t => t.stop()); recordingError.value = e instanceof Error ? e.message : '录像暂不可用。' }
  finally { recordingBusy.value = false }
}
async function finishRecording(interrupted = false) {
  const current = recorder; if (!current) return
  recorder = undefined; recording.value = false; recordingBusy.value = true
  try { const item = await current.stop(interrupted); if (!disposed) { media.value.unshift(item); message.success(interrupted ? '已保存可恢复的录像片段。' : '录像已保存。') } }
  catch (e) { if (!disposed) recordingError.value = `${e instanceof Error ? e.message : '保存未完成。'} 已上传片段会继续保留，请在历史查看。` }
  finally { if (!disposed) recordingBusy.value = false }
}
async function switchCamera() {
  if (recording.value || recordingBusy.value || busy.value || flipping.value) return
  flipping.value = true
  try { await camera?.switchCamera(); front.value = camera?.isFront ?? true } catch (e) { fail(e) }
  finally { window.setTimeout(() => { flipping.value = false }, calm() ? 0 : 420) }
}
let historyRequest: ReturnType<typeof tryOnApi.history> | undefined
function loadHistory() {
  historyRequest ??= tryOnApi.history().then(result => {
    if (!disposed) { media.value = result.media; sessionHistory.value = result.sessions; historyPage.value = 1 }
    return result
  }).finally(() => { historyRequest = undefined })
  return historyRequest
}
async function restoreSession() {
  try {
    const { sessions } = await loadHistory()
    const previous = sessions.find(s => !finished(s))
    if (disposed || !previous) return
    let state = previous
    try { state = await tryOnApi.stop(previous.id) }
    catch (e) { emergencyStop(previous.id); fail(e) }
    if (disposed) return
    if (finished(state)) await refresh()
    else { endingSessionId.value = state.id; lease.value = state }
  } catch (e) { fail(e) }
  finally { checkingSession.value = false }
}
async function openHistory() {
  leaveFullscreen()
  if (!checkingSession.value || live.value) await stop()
  if (disposed) return
  historyOpen.value = true; historyBusy.value = true
  try { await loadHistory() }
  catch (e) { fail(e) } finally { historyBusy.value = false }
}
async function moreHistory() { historyBusy.value = true; try { const page = historyPage.value + 1, result = await tryOnApi.history(page); media.value.push(...result.media); historyPage.value = page } catch (e) { fail(e) } finally { historyBusy.value = false } }
function remove(item: Media) { modal.confirm({ title: '删除这份拍摄结果？', content: '删除后将立即撤销访问，其他拍摄结果保留。', okText: '删除结果', cancelText: '保留', okButtonProps: { danger: true }, async onOk() { await tryOnApi.remove(item.id); media.value = media.value.filter(m => m.id !== item.id) } }) }
async function repeat(item: Media) {
  try { const items = await tryOnApi.repeatItems(item.id); selected.value = items.map(i => ({ type: i.type, id: i.id, revision: i.revision, assetId: i.assetId })); historyOpen.value = false } catch (e) { fail(e); return }
  try { const p = await tryOnApi.repeat(item.id); applyPrepared(p); historyOpen.value = false; error.value = ''; message.info('组合已恢复，请打开相机后主动开始。') }
  catch (e) { fail(e); message.warning('素材可能已更新或临时衣物已过期，请重新选择。') }
}
async function latest() {
  if (latestBusy.value || preparing.value) return
  latestBusy.value = true
  try {
    if (pendingOutfit.value) await selectOutfit(pendingOutfit.value, true)
    else if (generating.value) await rebuild(true)
    else { const p = await build(true); applyPrepared(p); error.value = ''; message.success('已换成最新成品，所选衣物已保留。') }
  } catch (e) { fail(e) } finally { latestBusy.value = false }
}
watch(phase, (next, before) => {
  if ((next === 'live' && before !== 'recording') && !revealing.value) {
    placeSweep(); revealing.value = true; playSound('success'); haptic('success', 18)
    window.setTimeout(() => { revealing.value = false }, calm() ? 0 : 1300)
  }
  if (next !== 'live' && next !== 'recording') { swapped.value = false; pipOpen.value = true; away.reset(); absence.value = { state: 'ok' } }
  if (next === 'preview') { steady.reset(); gate.reset(); sampler?.resetRate(5) } else if (next === 'live' || next === 'recording') sampler?.setRate(2)
  if (next !== 'preview') hush()
  void nextTick(measure)
})
watch(frameReady, ready => { if (!ready) freezeLastFrame() }, { flush: 'sync' })
// 开机：画面从中心展开时轻响一声。
watch(cameraReady, on => { if (on && !calm()) { playSound('tick'); haptic('light', 10) } })
// 没识别到姿态时也念一次放置提示；姿态就绪后由每次识别结果驱动。
watch(() => showGuide.value && line.value.text, () => speakGuide())
// 人离开画面：看不到屏幕的人更需要听到，绕过节流念一次。
watch(() => absence.value.state, state => { if (state === 'warn' && voiceOn.value) say('画面里没有人，稍后会自动结束试穿') })
watch(silentChoice, open => { if (open) leaveFullscreen() })
watch(search, () => { stripDone = false; clearTimeout(searchTimer); searchTimer = window.setTimeout(() => { void loadGarments() }, 250) })
const stateName = (state: string) => ({ QUEUED:'排队中', OFFERED:'等待确认', RESERVED:'已授权', SIGNING:'申请连接', CONNECTING:'连接中', WAITING_FRAME:'等待画面', GENERATING:'试穿中', STOPPING:'结束中', UNKNOWN:'消耗等你确认', CLOSED:'已结束', FAILED:'启动失败', CANCELLED:'已取消' }[state] || '等你确认')
const offAccount = onAccountChange(() => { if (accountIsStale()) { background(); void stop(true); void camera?.dispose() } })
onMounted(async () => {
  try { await refresh() }
  catch (e) { fail(e) }
  finally { loading.value = false }
  if (disposed) return

  void restoreSession()
  if (cap.value?.enabled) {
    prewarmSdk(); void checkNetwork(); void loadFollowPoses()
    const garmentsLoaded = loadGarments().finally(() => { garmentsLoading.value = false })
    const outfitsLoaded = tryOnApi.outfits().then(rows => { if (!disposed) outfits.value = rows }).catch(fail)
      .finally(() => { outfitsLoading.value = false })
    const looksLoaded = loadLooks().finally(() => { looksLoading.value = false })
    void selectFromRoute(garmentsLoaded, outfitsLoaded, looksLoaded).catch(fail)
  }
  if (route.query.history) void openHistory()
  else if (route.query.open && cap.value?.enabled && !tierChoices.value.length) {
    // 直接打开本地预览，选衣和旧会话清理继续在后台进行。
    const rest = { ...route.query }; delete rest.open
    void router.replace({ query: rest })
    void openCamera()
  }
  pulseTimer = window.setInterval(() => { void pulse() }, 5000); clockTimer = window.setInterval(() => { now.value = Date.now() }, 500)
  document.addEventListener('visibilitychange', background); window.addEventListener('pagehide', background)
})

async function selectFromRoute(garmentsLoaded: Promise<void>, outfitsLoaded: Promise<void>, looksLoaded: Promise<void>) {
  const { garment, look, outfit, temporary: temp } = route.query
  const temporaryId = typeof temp === 'string' && /^[a-f0-9-]{36}$/.test(temp) ? temp : null
  const entry = { garment: typeof garment === 'string', look: typeof look === 'string', outfit: typeof outfit === 'string', temporary: Boolean(temporaryId) }
  const firstTab = entry.look ? LOOK_TAB : initialPickerTab({ looks: 0, ...entry })
  tab.value = firstTab
  void looksLoaded.then(() => {
    if (disposed) return
    const next = initialPickerTab({ looks: looks.value.length, ...entry })
    if (tab.value === LOOK_TAB && !looks.value.length || tab.value === firstTab && !picker.value) tab.value = next
  })
  let current = selected.value
  if (typeof garment === 'string') {
    await garmentsLoaded
    if (disposed || selected.value !== current || preparing.value) return
    const g = garments.value.find(item => item.id === garment) || await tryOnApi.garment(garment)
    if (disposed || selected.value !== current || preparing.value) return
    if (!garments.value.some(item => item.id === g.id)) garments.value.unshift(g)
    if (g.ready) selected.value = [{ type: 'GARMENT', id: g.id, revision: g.revision, assetId: g.assetId }]
    else error.value = '该衣物尚无可用成品，请完成处理后再试。'
    current = selected.value
  }
  if (typeof look === 'string') {
    await looksLoaded
    if (disposed || selected.value !== current || preparing.value) return
    selected.value = [{ type: 'LOOK', id: look }]
    current = selected.value
  }
  if (temporaryId) {
    const item = takeTemporary(temporaryId)
    if (!temporary.value.some(t => t.id === item.id)) temporary.value.push(item)
    selected.value = [{ type: 'TEMPORARY', id: item.id }]
    current = selected.value
  }
  if (typeof outfit === 'string') {
    await outfitsLoaded
    if (!disposed && selected.value === current) await selectOutfit(outfit, false, true)
  }
}
const layoutQuery = window.matchMedia(CAMERA_LAYOUT_QUERY), syncNarrow = () => { narrow.value = layoutQuery.matches; void nextTick(measure) }, syncFullscreen = () => { fullscreen.value = Boolean(document.fullscreenElement) }
const portraitQuery = window.matchMedia('(orientation: portrait)'), coarseQuery = window.matchMedia('(pointer: coarse)')
const syncDevice = () => { portrait.value = portraitQuery.matches; coarse.value = coarseQuery.matches }
let layoutObserver: ResizeObserver | undefined
onMounted(() => {
  layoutObserver = new ResizeObserver(measure)
  for (const el of [stageArea.value, stage.value, dock.value, topbar.value]) if (el) layoutObserver.observe(el)
  measure(); layoutQuery.addEventListener('change', syncNarrow); portraitQuery.addEventListener('change', syncDevice); coarseQuery.addEventListener('change', syncDevice); document.addEventListener('fullscreenchange', syncFullscreen)
})
onBeforeUnmount(() => { startTiming.finish('CANCELLED'); disposed = true; action++; stopPose(); if (importPreview.value) URL.revokeObjectURL(importPreview.value); layoutObserver?.disconnect(); layoutQuery.removeEventListener('change', syncNarrow); portraitQuery.removeEventListener('change', syncDevice); coarseQuery.removeEventListener('change', syncDevice); document.removeEventListener('fullscreenchange', syncFullscreen); flyDone(); offAccount(); clearInterval(pulseTimer); clearInterval(clockTimer); clearTimeout(rebuildTimer); clearTimeout(searchTimer); document.removeEventListener('visibilitychange', background); window.removeEventListener('pagehide', background); if (lease.value && !finished(lease.value)) emergencyStop(lease.value.id); void finishRecording(true); void camera?.dispose() })
</script>

<template>
  <section class="tryon-page" :class="[`phase-${phase}`, { 'is-clean': clean }]">
    <div ref="body" class="tryon-body">
      <div ref="stageArea" class="tryon-stage-area">
        <div ref="stage" class="tryon-stage" :class="[`fit-${fit}`, { 'is-pip': showsResult, 'is-swapped': swapped, 'pip-off': !pipOpen, 'is-dragging': !!dragPosition, 'is-revealing': revealing, 'is-flipping': flipping, 'is-working': phase === 'connecting' || phase === 'queued', 'camera-on': cameraReady, 'is-cover': !cameraReady }]" :style="stageStyle">
          <div ref="host" class="tryon-video-host" aria-label="摄像头与试穿画面"></div>
          <canvas v-show="freezing" ref="freezeCanvas" class="tryon-freeze" aria-hidden="true" @animationend="freezing = false"></canvas>
          <div v-if="cameraReady" class="tryon-gesture" aria-hidden="true" @pointerdown="gestureDown" @pointerup="gestureUp" @pointercancel="gesture = undefined"></div>

          <div class="tryon-viewfinder" aria-hidden="true"><i></i><i></i><i></i><i></i><span class="tryon-scan"></span></div>
          <TryOnGuide v-if="showGuide" :scope="scope" :parts="guideMarks" :ready="guideReady" :big="bigText" />
          <TryOnFollow v-if="followPose && cameraReady" :pose="followPose" :box="followBox" :mirrored="followMirror" :matched="followMatched" />
          <span v-if="revealing" class="tryon-sweep" :style="sweepStyle" aria-hidden="true"></span>
          <span v-if="flashKey" :key="flashKey" class="tryon-flash" aria-hidden="true"></span>
          <img v-if="fly" class="tryon-fly" :src="fly.url" alt="" :style="{ '--fly-x': `${fly.x}px`, '--fly-y': `${fly.y}px` }" @animationend="flyDone" />

          <a-button v-if="showsResult && pipOpen" class="tryon-pip-hit" type="text" :aria-label="swapped ? '切回试穿画面为主画面，可拖动' : '切换原画为主画面，可拖动'" @pointerdown="pipDown" @pointermove="pipMove" @pointerup="pipUp" @pointercancel="pipUp" @click="pipClick"><span class="tryon-pip-tag">{{ swapped ? '试穿效果' : '原画' }}</span></a-button>

          <Transition name="tryon-iris">
            <div v-if="!cameraReady" class="tryon-stage-cover">
              <span class="tryon-cover-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
              <a-spin v-if="loading" size="large" />
              <div v-else class="tryon-cover-body">
                <span class="tryon-camera-symbol" aria-hidden="true"><CameraOutlined /></span>
                <h2>{{ cap?.enabled ? '把衣柜穿在身上' : '实时试穿暂未开通' }}</h2>
                <ol v-if="cap?.enabled" class="tryon-cover-steps">
                  <li :class="{ done: selected.length > 0 }"><b>1</b>选衣物</li>
                  <li><b>2</b>相机预览 · 免费</li>
                  <li><b>3</b>开始试穿 · 计时</li>
                </ol>
                <p v-else>由管理员开通，你仍可查看已保存的拍摄结果。</p>
                <div v-if="cap?.enabled && tierChoices.length" class="tryon-tier-picker">
                  <a-radio-group :value="selectedTier" :disabled="savingTier" aria-label="选择试穿画质" @update:value="chooseTier">
                    <a-radio-button v-for="item in tierChoices" :key="item.tier" :value="item.tier">{{ item.tier === 'STANDARD' ? '标准' : '高质量' }} · 今日剩余 {{ duration(item.quota.remaining) }}</a-radio-button>
                  </a-radio-group>
                  <p v-if="tierNotice" role="status">{{ tierNotice }}</p>
                </div>
                <div class="tryon-cover-actions">
                  <a-button v-if="cap?.enabled" type="primary" size="large" :loading="busy" :disabled="savingTier" @click="openCamera"><template #icon><CameraOutlined /></template>{{ busy ? '正在打开相机' : '打开相机' }}</a-button>
                  <a-button size="large" @click="openHistory"><template #icon><PictureOutlined /></template>拍摄历史</a-button>
                </div>
              </div>
            </div>
          </Transition>

          <header ref="topbar" class="tryon-topbar">
            <a-button type="text" class="camera-tool" aria-label="返回" @click="goBack(router, '/wardrobe')"><LeftOutlined /></a-button>
            <div v-if="!narrow" class="tryon-status" :class="{ live: showsResult, waiting: phase === 'connecting' || phase === 'queued' || phase === 'offered' || phase === 'stopping' }"><i></i><span>{{ status }}</span></div>
            <template v-else>
              <a-tooltip :title="status" trigger="click" placement="bottomLeft" :get-popup-container="popupHost"><a-button type="text" class="camera-tool tryon-light" :class="`is-${light}`" :aria-label="`当前状态：${status}`"><i aria-hidden="true"></i></a-button></a-tooltip>
              <Transition name="tryon-fade"><div v-if="timer" class="tryon-timer" :class="`is-${timer.tone}`" role="timer" :aria-label="timer.label"><span>{{ timer.text }}</span><b v-if="timer.fraction !== null" aria-hidden="true"><em :style="{ transform: `scaleX(${timer.fraction})` }"></em></b></div></Transition>
            </template>
            <div class="tryon-tools">
              <a-button v-if="cameraReady && followPoses.length && !clean" type="text" class="camera-tool tryon-follow-tool" :class="{ on: followOpen }" :aria-pressed="followOpen" aria-label="跟着摆" @click="toggleFollow"><UserOutlined /><span v-if="!narrow || !timer">跟着摆</span></a-button>
              <a-button v-if="showsResult" type="text" class="camera-tool" :aria-label="pipOpen ? '隐藏原画小窗' : '显示原画小窗'" :aria-pressed="pipOpen" @click="togglePip"><EyeOutlined v-if="pipOpen" /><EyeInvisibleOutlined v-else /></a-button>
              <a-popover v-else-if="!narrow && !clean && (phase === 'preview' || phase === 'cover')" trigger="click" placement="bottomRight" title="画面比例" :get-popup-container="popupHost"><template #content><a-segmented :value="aspect" :options="aspectOptions" @change="changeAspect" /><p class="tryon-info-copy">拍全身用 9:16 或 3:4。切换免费，开始后固定。</p></template><a-button type="text" class="camera-tool tryon-aspect" :aria-label="`画面比例 ${aspect}`">{{ aspect }}</a-button></a-popover>
              <a-tooltip v-if="cameraReady && !narrow && !clean" :title="live ? '结束试穿并关闭相机' : '关闭相机'" placement="bottom" :get-popup-container="popupHost"><a-button type="text" class="camera-tool" :aria-label="live ? '结束试穿并关闭相机' : '关闭相机'" :disabled="busy || recordingBusy" @click="closeCamera"><PoweroffOutlined /></a-button></a-tooltip>
              <a-tooltip v-if="cameraReady && !narrow && !clean" :title="fit === 'cover' ? '完整显示画面' : '铺满取景框'" placement="bottom" :get-popup-container="popupHost"><a-button type="text" class="camera-tool" :aria-label="fit === 'cover' ? '完整显示画面' : '铺满取景框'" @click="toggleFit"><BorderOutlined v-if="fit === 'cover'" /><ColumnWidthOutlined v-else /></a-button></a-tooltip>
              <a-button v-if="!narrow && cameraReady && !clean" type="text" class="camera-tool" :aria-label="fullscreen ? '退出全屏' : '全屏试穿'" @click="toggleFullscreen"><CompressOutlined v-if="fullscreen" /><ExpandOutlined v-else /></a-button>
              <a-tooltip v-if="voiceSupported && !narrow && cameraReady" :title="voiceChosen ? '关闭语音提示' : '打开语音提示：站远了也能听到取景提示'" placement="bottom" :get-popup-container="popupHost"><a-button type="text" class="camera-tool" :aria-pressed="voiceChosen" :aria-label="voiceChosen ? '关闭语音提示' : '打开语音提示'" @click="toggleVoice"><SoundFilled v-if="voiceChosen" /><SoundOutlined v-else /></a-button></a-tooltip>
              <a-popover title="连接状态" trigger="click" placement="bottomRight" :get-popup-container="popupHost">
                <template #content>
                  <div class="tryon-health">
                    <p><strong>站点网络</strong><span>{{ networkText }}</span></p>
                    <p v-if="liveNetworkText"><strong>视频连接</strong><span>{{ liveNetworkText }}</span></p>
                    <p v-for="q in qualityRows" :key="q.label"><strong>{{ q.label }}</strong><span>{{ q.text }}</span></p>
                    <template v-if="canAdjustQuality">
                      <p><strong>回传目标</strong><span aria-live="polite">{{ qualityTargetLabel }}</span></p>
                      <a-space size="small" role="group" aria-label="手动切换回传画质">
                        <a-button v-for="option in qualityOptions" :key="option.level" size="small" :type="qualityTarget === option.level ? 'primary' : 'default'" :aria-pressed="qualityTarget === option.level" :disabled="qualityPending !== undefined" :loading="qualityPending === option.level" @click="setResultQuality(option.level)">{{ option.label }}</a-button>
                      </a-space>
                      <p v-if="qualityError" class="tryon-info-copy" role="alert">{{ qualityError }}</p>
                      <p class="tryon-info-copy">最高按当前比例请求原尺寸。切换无需重连，试穿继续计时。网络变化仍会自动调档，分辨率以「实际收到」为准。</p>
                    </template>
                    <p v-if="cap?.enabled"><strong>额度</strong><TryOnQuota :remaining="dailyRemaining" :points="tierPoints" :tier-price="tierPrice" :needs-points="needsPoints" /></p>
                    <p><strong>姿态检查</strong><span>{{ poseText }}</span></p>
                    <p class="tryon-info-copy">画质数据只在本机显示。姿态检查没加载好也能正常试穿。</p>
                    <a-button size="small" :loading="probing" @click="checkNetwork(true)">重新检测网络</a-button>
                  </div>
                </template>
                <a-button type="text" class="camera-tool tryon-health-tool" :class="`is-${healthLevel}`" :aria-label="`连接状态：${networkText}`"><WifiOutlined /><i v-if="poseStatus?.state === 'loading'" class="tryon-health-dot" aria-hidden="true"></i></a-button>
              </a-popover>
              <a-tooltip :title="clean ? '显示全部界面' : '隐藏多余界面'" placement="bottom" :get-popup-container="popupHost"><a-button type="text" class="camera-tool" :aria-pressed="clean" :aria-label="clean ? '显示全部界面' : '隐藏多余界面'" @click="toggleClean"><LayoutOutlined v-if="clean" /><ClearOutlined v-else /></a-button></a-tooltip>
              <a-popover v-if="narrow && !clean" v-model:open="moreOpen" trigger="click" placement="bottomRight" title="更多" :get-popup-container="popupHost"><template #content><div class="tryon-more">
                <div v-if="phase === 'preview' || phase === 'cover'" class="tryon-more-aspect"><span>画面比例</span><a-segmented :value="aspect" :options="aspectOptions" @change="changeAspect" /></div>
                <a-button v-if="voiceSupported" block :aria-pressed="voiceChosen" @click="fromMore(toggleVoice)"><SoundFilled v-if="voiceChosen" /><SoundOutlined v-else />{{ voiceChosen ? '关闭语音提示' : '打开语音提示' }}</a-button>
                <a-button v-if="cameraReady" block @click="fromMore(toggleFit)"><BorderOutlined v-if="fit === 'cover'" /><ColumnWidthOutlined v-else />{{ fit === 'cover' ? '完整显示画面' : '铺满取景框' }}</a-button>
                <a-button v-if="cameraReady" block :disabled="busy || recordingBusy" @click="fromMore(closeCamera)"><PoweroffOutlined />{{ live ? '结束试穿并关闭相机' : '关闭相机' }}</a-button>
                <p class="tryon-info-copy">打开相机只做本地预览。点击开始后，画面和参考图会发送给试穿服务。{{ timingNotice }}切后台会结束试穿。点小窗互换主画面，拖动可换位置；左右滑动切换拍照和录像（试精选时换一套），双击切换铺满。</p>
              </div></template><a-button type="text" class="camera-tool" aria-label="更多设置与说明"><EllipsisOutlined /></a-button></a-popover>
              <a-popover v-if="!narrow && !clean" title="试穿与拍摄说明" placement="bottomRight" :get-popup-container="popupHost"><template #content><p class="tryon-info-copy">打开相机只做本地预览。点击开始后，画面和参考图会发送给试穿服务。{{ timingNotice }}录像声音仅用于本地混录。切后台会结束试穿，未上传的最后片段可能丢失。</p><p class="tryon-info-copy">点小窗互换主画面，拖动可换位置；左右滑动切换拍照和录像（试精选时换一套），手机上双击切换铺满。无论看哪个画面，保存的都是试穿效果。</p></template><a-button type="text" class="camera-tool" aria-label="查看试穿说明"><InfoCircleOutlined /></a-button></a-popover>
            </div>
          </header>

          <div v-if="railShown" class="tryon-rail-slot">
            <TryOnFilmstrip :open="railOpen" :chips="selectedChips" :garments="garments" :outfits="outfits" :garments-loading="garmentsLoading" :outfits-loading="outfitsLoading" :selected="selected" :selected-outfit="selectedOutfit" :blocked="pickerProps.blocked" :busy-id="selectingOutfit" :title="selectionTitle" @update:open="setRail" @clear="clearSelection" @toggle="toggle" @outfit="selectOutfit" @more="stripMore" @all="picker = true" @upload="tab = '临时上传'; picker = true" />
          </div>

          <Transition name="tryon-fade"><div v-if="recording" class="tryon-recording-status" role="status"><i></i>REC {{ duration(recordingSeconds) }}<small>已上传 {{ (uploadedBytes / 1024).toFixed(0) }} KiB</small></div></Transition>

          <div ref="dock" class="tryon-dock" :class="{ 'is-loading': loading }">
            <div class="tryon-notice-area" aria-live="polite">
              <div v-if="absence.state === 'warn'" class="tryon-notice is-away" role="alert"><strong>画面里没有人</strong><small>{{ absence.secondsLeft }} 秒后自动结束试穿，以免继续计时。</small><a-button size="small" @click="stillHere">我还在，继续</a-button></div>
              <Transition name="tryon-rise" mode="out-in"><span v-if="showGuide" :key="line.text" class="tryon-pose-check" :class="[`is-${line.tone}`, { 'is-far': !!bigText }]" role="status"><CheckCircleFilled v-if="line.tone === 'ready'" /><ExclamationCircleFilled v-else-if="line.tone === 'adjust'" /><BulbOutlined v-else />{{ line.text }}</span></Transition>
              <Transition name="tryon-rise" mode="out-in">
                <div v-if="notice === 'error'" key="error" class="tryon-notice is-error" role="alert"><p>{{ error }}</p><a-button v-if="canUseLatest" size="small" :loading="latestBusy" @click="latest">使用最新成品</a-button><a-button v-else type="text" size="small" @click="error=''">收起</a-button></div>
                <div v-else-if="notice === 'connecting'" key="connecting" class="tryon-notice is-progress" role="status">
                  <strong><LoadingOutlined spin /> {{ busyPhase || '等待第一帧试穿效果' }}</strong>
                  <ol class="tryon-steps"><li v-for="(step, index) in CONNECT_STEPS" :key="step" :class="{ done: index < stepIndex, current: index === stepIndex }"><i></i><span>{{ step }}</span></li></ol>
                  <small v-if="startedAtMs"><JobEta kind="REALTIME_START" :tier="selectedTier" :started-at="startedAtMs" slow-text="网络有点慢，再等等" /></small>
                  <small>{{ lease ? '请保持人在画面中，超时会自动结束。' : '选好的衣物正在核对，还未开始计时。' }}</small>
                </div>
                <div v-else-if="notice === 'queued'" key="queued" class="tryon-notice" role="status"><strong>正在排队</strong><small>排队不计费，轮到你时需要再点一次开始。</small></div>
                <div v-else-if="notice === 'offered'" key="offered" class="tryon-notice is-offer" role="status"><strong>轮到你了</strong><small>名额保留 {{ waitSeconds }} 秒，点快门连接实时服务。</small></div>
                <div v-else-if="notice === 'stopping'" key="stopping" class="tryon-notice" role="status"><strong><LoadingOutlined spin /> 正在结束并核对消耗</strong><small>核对完成后会释放未使用的预留额度。</small></div>
                <p v-else :key="`hint-${swapped}`" class="tryon-start-hint" :class="{ active: showsResult }" role="status">{{ swapped ? '正在看原画，拍摄仍保存试穿效果。' : startHint }}</p>
              </Transition>
              <a-alert v-if="recordingError" class="tryon-recording-error" type="warning" show-icon :message="recordingError" closable @close="recordingError=''" />
            </div>

            <div v-if="followOpen && cameraReady && followPoses.length" class="tryon-follow-strip">
              <div class="tryon-follow-row" role="listbox" aria-label="跟着摆的动作">
                <a-button v-for="p in followPoses" :key="p.id" type="text" role="option" class="tryon-follow-item" :class="{ on: followId === p.id }" :aria-selected="followId === p.id" @click="chooseFollow(p.id)"><span class="tryon-follow-thumb"><PoseFigure :pose="p" /></span><b>{{ p.name }}</b></a-button>
              </div>
              <small v-if="followStatus">{{ followStatus }}</small>
            </div>

            <div class="tryon-controls">
              <div class="tryon-selection-row">
                <a-button v-if="cap?.enabled" class="tryon-current" :aria-label="`选择试穿衣物，${selected.length}件已选`" @click="picker=true">
                  <img v-image-loading v-if="prepared" class="tryon-current-image" :src="mediaUrl(prepared.previewUrl)" alt="当前试穿衣物组合" />
                  <OutfitThumbnail v-else-if="chosenOutfit" class="tryon-current-image" :scene="chosenOutfit.scene" :title="chosenOutfit.name" />
                  <span v-else class="tryon-current-placeholder"><PlusOutlined /></span>
                  <span class="tryon-current-copy"><strong>{{ selectionTitle }}</strong><small>{{ selected.length ? selectionSummary : looks.length ? '精选、衣柜、搭配或临时上传' : '衣柜、搭配或临时上传' }}</small></span>
                  <RightOutlined class="tryon-current-arrow" />
                </a-button>
                <a-button v-if="cap?.enabled && selected.length" class="tryon-clear" shape="circle" :disabled="pickerProps.blocked" aria-label="清空已选衣物" @click="clearSelection"><CloseOutlined /></a-button>
                <Transition name="tryon-fade"><a-button v-if="showsResult || phase === 'offered'" class="tryon-end" danger @click="stop()">{{ phase === 'offered' ? '放弃' : '结束试穿' }}</a-button></Transition>
              </div>
              <div class="tryon-mode"><a-segmented v-model:value="captureMode" :options="['拍照','录像']" :disabled="recording || recordingBusy" /></div>
              <div ref="historySlot" class="tryon-slot-history"><a-button :key="bumpKey" class="tryon-history-thumb" :class="{ bump: bumpKey }" aria-label="查看拍摄历史" @click="openHistory"><img v-image-loading v-if="captureImage" :src="mediaUrl(captureImage.url)" alt="最近拍摄的试穿照片" /><PictureOutlined v-else /></a-button></div>
              <TryOnShutter class="tryon-slot-shutter" :ready="guideReady && intent === 'start'" :intent="intent" :label="shutterLabel" :text="shutterText" :progress="shutterProgress" :busy="recordingBusy || busy && intent === 'open' || intent === 'start' && busy" @press="pressShutter" />
              <div class="tryon-slot-flip"><a-button class="tryon-flip" shape="circle" :disabled="recording || recordingBusy || busy || !cameraReady" aria-label="切换前后摄像头" @click="switchCamera"><SwapOutlined /></a-button></div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <a-drawer v-model:open="picker" title="选择试穿衣物" :placement="narrow ? 'bottom' : 'right'" height="min(76dvh, 760px)" :width="420" :mask="narrow" :get-container="popupHost" root-class-name="tryon-material-drawer"><p v-if="generating" class="tryon-paid-notice">选衣期间仍在计时 · {{ duration(remaining) }} <a-button size="small" danger @click="stop()">停止试穿</a-button></p><TryOnPicker v-bind="pickerProps" v-model:search="search" v-model:tab="tab" :popup-host="popupHost" @toggle="toggle" @outfit="selectOutfit" @more="loadGarments(true)" @latest="latest" @clear="clearSelection" @role="setRole" /><template #footer><div class="tryon-picker-footer"><span>{{ chosenLook ? '已选精选整套' : selected.length ? `已选 ${selected.length} 件衣物` : '尚未选择衣物' }}<a-button v-if="selected.length" type="link" size="small" :disabled="pickerProps.blocked" @click="clearSelection">清空</a-button></span><a-button type="primary" :disabled="preparing" @click="picker=false">{{ selected.length ? '选好了，返回相机' : '返回相机' }}</a-button></div></template></a-drawer>
    <a-drawer v-model:open="historyOpen" title="拍摄历史" placement="right" :width="'min(100vw, 620px)'"><a-alert type="info" show-icon message="历史查看期间已停止实时连接。" /><a-segmented v-model:value="historyFilter" :options="['全部','照片','视频']" block /><a-spin :spinning="historyBusy"><a-empty v-if="!visibleMedia.length" description="主动拍摄的照片和录像会保存在这里" /><article v-for="item in visibleMedia" :key="item.id" class="tryon-history-item"><MediaPreview v-if="item.type==='VIDEO' && ['READY','PARTIAL'].includes(item.state)" :src="mediaUrl(item.url)" :duration-ms="item.durationMs" /><img v-image-loading v-else-if="item.type==='PHOTO'" :src="mediaUrl(item.url)" alt="AI试穿效果" /><div v-else class="tryon-pending-media">{{ item.state === 'UNRECOVERABLE' ? '片段不足以恢复录像，可删除释放空间' : '分段已上传，正在恢复可用片段' }}</div><div><strong>{{ item.type==='PHOTO' ? '试穿照片' : `${item.state==='PARTIAL'?'中断片段':'录像'} · ${duration(item.durationMs/1000)}` }}</strong><p>{{ new Date(item.createdAtMs).toLocaleString() }} <template v-if="item.type==='VIDEO'"> · {{ item.hasAudio?'有声':'无声' }} · {{ item.mimeType.split('/')[1]?.toUpperCase() }}</template></p><div class="tryon-history-actions"><a-button :href="mediaUrl(item.downloadUrl)" :disabled="!['READY','PARTIAL'].includes(item.state)" @click="saveInApp($event, item)"><DownloadOutlined /> 下载</a-button><a-button v-if="cap?.enabled" @click="repeat(item)">再次试穿</a-button><a-button type="text" danger aria-label="删除结果" @click="remove(item)"><DeleteOutlined /></a-button></div></div></article><a-button block :loading="historyBusy" @click="moreHistory">加载更多结果</a-button><a-collapse v-if="sessionHistory.length" ghost><a-collapse-panel key="sessions" header="查看会话与用量记录"><p v-for="s in sessionHistory" :key="s.id" class="tryon-session-history">{{ new Date(s.createdAtMs).toLocaleString() }} · {{ stateName(s.state) }} · {{ duration(s.userSeconds) }}</p></a-collapse-panel></a-collapse></a-spin></a-drawer>
    <a-modal :open="!!importChoice" title="这件衣服怎么用？" :footer="null" :width="520" :closable="!uploading" :mask-closable="!uploading" :keyboard="!uploading" @cancel="closeImport">
      <div class="tryon-import">
        <img v-if="importPreview && !importPreviewBroken" :src="importPreview" class="tryon-import-thumb" alt="刚选的照片" @error="importPreviewBroken = true" />
        <div class="tryon-import-cards">
          <a-button class="tryon-import-card" :class="{ 'is-busy': uploading }" :disabled="uploading" :aria-busy="uploading" @click="uploadTemporary">
            <b>只在这次试穿用</b>
            <small v-if="uploading" role="status"><LoadingOutlined /> {{ uploadPhase || '正在准备…' }}</small>
            <small v-else>马上能试，不进衣柜，七天后自动删除</small>
          </a-button>
          <a-button class="tryon-import-card" :disabled="uploading" @click="importGarment">
            <b>收进衣柜</b>
            <small>自动抠图、识别品类，之后推荐和搭配都能用</small>
          </a-button>
        </div>
        <p v-if="importError" class="tryon-import-error" role="alert">{{ importError }}</p>
        <div class="tryon-import-where">
          <span>穿在哪里</span>
          <a-segmented size="small" :value="importWhere" :options="[{ value: 'auto', label: '自动' }, { value: 'pick', label: '指定位置' }]" :disabled="uploading" @change="chooseWhere" />
        </div>
        <a-select v-if="importWhere === 'pick'" v-model:value="importRole" class="tryon-import-role" show-search option-filter-prop="label" :options="WEAR_GROUPS" :disabled="uploading" placeholder="例如头饰、手表、手持物；不选就按自动" aria-label="这件衣服穿在哪里" />
      </div>
    </a-modal>
    <a-modal v-model:open="silentChoice" title="麦克风暂不可用" :footer="null"><p>{{ microphoneError }}</p><div class="tryon-modal-actions"><a-button @click="silentChoice=false; record(true)">继续无声录像</a-button><a-button type="primary" @click="silentChoice=false; record()">重新申请麦克风</a-button></div></a-modal>
  </section>
</template>

<style scoped>
/* 舞台：顶满外壳留下的整块区域（外壳在试穿页隐藏顶栏和导航胶囊），控件和衣物栏都浮在舞台内，全屏时不丢。 */
.tryon-page {
  --ease-out: cubic-bezier(.22, 1, .36, 1);
  /* 清新改版：试穿页隐藏底部导航胶囊（shell/dock.css），取景框占满；左上角“返回衣柜”离开。 */
  --tryon-reserve: 0px;
  height: calc(100dvh - var(--tryon-reserve));
  min-height: 460px;
  touch-action: manipulation;
}
.tryon-body { height: 100%; min-height: 0; }
.tryon-body:fullscreen { background: #000; }
.tryon-stage-area { position: relative; height: 100%; min-width: 0; min-height: 0; }
/* 画面上的控件用一组变量着色：相机画面上是白字与毛玻璃，未开相机的浅色封面上换成站点墨色。 */
.tryon-stage {
  --cam-fg: #fff;
  --cam-soft: #ffffffd9;
  --cam-glass: #ffffff26;
  --cam-glass-hover: #ffffff40;
  --cam-edge: #ffffffb3;
  --cam-pill: #10171499;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
  isolation: isolate;
}
.tryon-stage.is-cover {
  --cam-fg: var(--ink);
  --cam-soft: var(--muted-strong);
  --cam-glass: var(--surface-alt);
  --cam-glass-hover: var(--selection-bg);
  --cam-edge: var(--line);
  --cam-pill: var(--surface-alt);
  background: var(--paper);
}
.tryon-video-host { position: absolute; inset: 0; z-index: 0; isolation: isolate; }
.camera-on .tryon-video-host { animation: tryon-lens-open .9s var(--ease-out); }
.is-flipping .tryon-video-host { animation: tryon-flip .42s ease-in-out; }
.tryon-gesture { position: absolute; inset: 0; z-index: 4; touch-action: none; }
.tryon-freeze { position: absolute; inset: 0; z-index: 2; width: 100%; height: 100%; object-fit: contain; animation: tryon-fade-out .55s ease forwards; }
.fit-cover .tryon-freeze { object-fit: cover; }

/* 两路画面：原画先占满，首帧到达后飞进小窗，露出下方的试穿画面。 */
.tryon-video-host :deep(.tryon-local),
.tryon-video-host :deep(.tryon-remote) {
  position: absolute !important;
  inset: auto !important;
  left: 0 !important;
  top: 0 !important;
  width: 100% !important;
  height: 100% !important;
  overflow: hidden;
  transition: left .72s var(--ease-out), top .72s var(--ease-out), width .72s var(--ease-out), height .72s var(--ease-out), border-radius .72s var(--ease-out), box-shadow .72s ease, opacity .3s ease, transform .3s ease, filter .5s ease;
}
.tryon-video-host :deep(.tryon-local) { z-index: 3; }
.tryon-video-host :deep(.tryon-remote) { z-index: 1; visibility: hidden; }
.tryon-video-host.has-result :deep(.tryon-remote) { visibility: visible; }
.tryon-video-host :deep(video) { object-fit: contain !important; }
.fit-cover .tryon-video-host :deep(video) { object-fit: cover !important; }

.is-working .tryon-video-host :deep(.tryon-local) { filter: saturate(.7) brightness(.82); }
.is-revealing .tryon-video-host :deep(.tryon-remote) { animation: tryon-develop 1.1s var(--ease-out); }

.is-pip:not(.is-swapped) .tryon-video-host :deep(.tryon-local),
.is-pip.is-swapped .tryon-video-host :deep(.tryon-remote) {
  left: var(--pip-x) !important;
  top: var(--pip-y) !important;
  width: var(--pip-w) !important;
  height: var(--pip-h) !important;
  z-index: 5;
  border-radius: 14px;
  box-shadow: 0 0 0 2px #ffffffd9, 0 10px 28px #0007;
}
.is-pip:not(.is-swapped) .tryon-video-host :deep(.tryon-local video),
.is-pip.is-swapped .tryon-video-host :deep(.tryon-remote video) { object-fit: cover !important; }
.is-pip.is-swapped .tryon-video-host :deep(.tryon-local) { z-index: 1; }
.is-pip.pip-off .tryon-video-host :deep(.tryon-local) { opacity: 0; transform: scale(.6); }
.is-dragging .tryon-video-host :deep(.tryon-local),
.is-dragging .tryon-video-host :deep(.tryon-remote) { transition: none; }

.tryon-pip-hit.ant-btn {
  position: absolute;
  left: var(--pip-x);
  top: var(--pip-y);
  z-index: 6;
  width: var(--pip-w);
  height: var(--pip-h);
  padding: 0;
  background: transparent;
  border-radius: 14px;
  cursor: grab;
  touch-action: none;
  animation: tryon-fade-in .4s ease .45s backwards;
  transition: left .72s var(--ease-out), top .72s var(--ease-out), width .72s var(--ease-out), height .72s var(--ease-out);
}
.tryon-pip-hit.ant-btn:hover { background: transparent; }
.tryon-pip-hit.ant-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.is-dragging .tryon-pip-hit.ant-btn { transition: none; cursor: grabbing; }
.tryon-pip-tag { position: absolute; left: 6px; bottom: 6px; padding: 2px 6px; font-size: 11px; line-height: 1.4; color: #fff; background: #0009; border-radius: 6px; }

/* 取景框与连接扫描：只在连接和排队时出现。 */
.tryon-viewfinder { position: absolute; inset: 12% 9% 30%; z-index: 4; pointer-events: none; opacity: 0; transition: opacity .4s ease; }
.is-working .tryon-viewfinder { opacity: 1; }
.tryon-viewfinder i { position: absolute; width: 26px; height: 26px; border: 2px solid #ffffffd9; }
.tryon-viewfinder i:nth-child(1) { left: 0; top: 0; border-right: 0; border-bottom: 0; border-radius: 8px 0 0; }
.tryon-viewfinder i:nth-child(2) { right: 0; top: 0; border-left: 0; border-bottom: 0; border-radius: 0 8px 0 0; }
.tryon-viewfinder i:nth-child(3) { left: 0; bottom: 0; border-right: 0; border-top: 0; border-radius: 0 0 0 8px; }
.tryon-viewfinder i:nth-child(4) { right: 0; bottom: 0; border-left: 0; border-top: 0; border-radius: 0 0 8px; }
.tryon-scan { position: absolute; left: 0; right: 0; top: 0; height: 2px; background: linear-gradient(90deg, #9fe8c300, #9fe8c3, #9fe8c300); box-shadow: 0 0 18px 4px #9fe8c366; animation: tryon-scan 2.2s ease-in-out infinite alternate; }
.tryon-sweep { position: absolute; left: 0; right: 0; top: var(--sweep-top, 0px); height: var(--sweep-height, 100%); z-index: 4; pointer-events: none; }
.tryon-sweep::before { content: ''; position: absolute; left: 8%; right: 8%; top: 0; height: 2px; background: linear-gradient(90deg, #9fe8c300, #fff 30%, #fff 70%, #9fe8c300); box-shadow: 0 0 22px 6px #9fe8c380; animation: tryon-wear 1.1s var(--ease-out) forwards; }
.tryon-sweep::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, #9fe8c300, #9fe8c32e 90%, #9fe8c300); transform-origin: top; animation: tryon-wear-tint 1.1s var(--ease-out) forwards; }
.tryon-flash { position: absolute; inset: 0; z-index: 7; pointer-events: none; background: #fff; opacity: 0; animation: tryon-flash .32s ease-out; }
.tryon-fly { position: absolute; left: 50%; top: 50%; z-index: 8; width: 46%; max-height: 60%; object-fit: contain; pointer-events: none; border: 3px solid #fff; border-radius: 10px; transform: translate(-50%, -50%); animation: tryon-fly .68s var(--ease-out) .1s forwards; }

/* 封面：未开相机时用站点浅色底与细取景角，不再铺深绿渐变。 */
.tryon-stage-cover { position: absolute; inset: 0; z-index: 9; display: grid; place-items: center; padding: 72px 28px 132px; color: var(--ink); text-align: center; background: var(--paper); }
.tryon-cover-frame { position: absolute; inset: 72px max(24px, 6%) 112px; pointer-events: none; }
.tryon-cover-frame i { position: absolute; width: 28px; height: 28px; border: 1.5px solid var(--line); }
.tryon-cover-frame i:nth-child(1) { left: 0; top: 0; border-right: 0; border-bottom: 0; border-radius: 10px 0 0; }
.tryon-cover-frame i:nth-child(2) { right: 0; top: 0; border-left: 0; border-bottom: 0; border-radius: 0 10px 0 0; }
.tryon-cover-frame i:nth-child(3) { left: 0; bottom: 0; border-right: 0; border-top: 0; border-radius: 0 0 0 10px; }
.tryon-cover-frame i:nth-child(4) { right: 0; bottom: 0; border-left: 0; border-top: 0; border-radius: 0 0 10px; }
.tryon-cover-body { position: relative; display: flex; flex-direction: column; align-items: center; gap: 14px; max-width: 420px; }
.tryon-tier-picker { display: grid; justify-items: center; gap: 8px; max-width: 100%; text-align: center; }
.tryon-tier-picker :deep(.ant-radio-group) { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.tryon-tier-picker :deep(.ant-radio-button-wrapper) { border-radius: 4px; border-inline-start-width: 1px; }
.tryon-tier-picker :deep(.ant-radio-button-wrapper::before) { display: none; }
.tryon-camera-symbol { display: grid; place-items: center; width: 64px; height: 64px; font-size: 26px; color: var(--accent); background: var(--accent-soft); border-radius: 50%; }
.tryon-stage-cover h2 { margin: 6px 0 0; font-size: 22px; font-weight: 600; letter-spacing: .02em; }
.tryon-stage-cover p { max-width: 32ch; margin: 0; line-height: 1.8; color: var(--muted-strong); }
.tryon-cover-steps { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 18px; margin: 0; padding: 0; font-size: 13px; color: var(--muted-strong); list-style: none; }
.tryon-cover-steps li { display: flex; align-items: center; gap: 6px; }
.tryon-cover-steps b { display: grid; place-items: center; width: 18px; height: 18px; font-size: 11px; font-weight: 600; color: var(--muted-strong); background: var(--surface-alt); border: 1px solid var(--line); border-radius: 50%; }
.tryon-cover-steps .done { color: var(--accent); }
.tryon-cover-steps .done b { color: #fff; background: var(--accent); border-color: var(--accent); }
.tryon-cover-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 10px; }
.tryon-cover-actions .ant-btn { min-height: 44px; padding-inline: 22px; }
.is-cover .tryon-slot-history { visibility: hidden; }

/* 桌面衣物栏：贴舞台左侧，避开顶栏与底部快门。 */
.tryon-rail-slot { position: absolute; left: 16px; top: 68px; bottom: 116px; z-index: 11; display: flex; align-items: flex-start; pointer-events: none; }
.tryon-rail-slot > * { pointer-events: auto; }

/* 顶栏 */
.tryon-topbar { position: absolute; left: 0; right: 0; top: 0; z-index: 10; display: flex; align-items: center; gap: 6px; padding: 10px 10px 24px; pointer-events: none; background: linear-gradient(180deg, #0009, #0000); }
.tryon-topbar > *, .tryon-tools > * { pointer-events: auto; }
.tryon-tools { display: flex; align-items: center; margin-left: auto; }
.camera-tool.ant-btn { flex: none; width: 44px; height: 44px; padding: 0; font-size: 19px; color: var(--cam-fg); }
.camera-tool.ant-btn:hover, .camera-tool.ant-btn:focus-visible { color: var(--cam-fg); background: var(--cam-glass); }
.tryon-aspect.ant-btn { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.tryon-status { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 7px 12px; font-size: 12px; line-height: 1.5; color: var(--cam-fg); font-variant-numeric: tabular-nums; white-space: nowrap; background: var(--cam-pill); border-radius: 20px; backdrop-filter: blur(10px); }
.tryon-status span { overflow: hidden; text-overflow: ellipsis; }
.tryon-status i { flex: none; width: 7px; height: 7px; background: var(--muted-subtle); border-radius: 50%; transition: background .3s ease; }
.tryon-status.live i { background: #7fe3a6; animation: tryon-pulse 1.6s ease-in-out infinite; }
.tryon-status.waiting i { background: #f2d28b; animation: tryon-pulse 1s ease-in-out infinite; }
/* 手机状态灯：颜色即状态，文字点开看。 */
.tryon-light.camera-tool.ant-btn { display: inline-grid; place-items: center; width: 26px; margin-left: -6px; }
.tryon-light i { display: block; width: 7px; height: 7px; border-radius: 50%; background: #ffffffeb; box-shadow: 0 0 0 2px #ffffff1f; transition: background .3s ease, box-shadow .3s ease; }
.tryon-light.is-off i { background: transparent; box-shadow: inset 0 0 0 2px #ffffff99; }
.tryon-light.is-wait i { background: #f5c451; box-shadow: 0 0 0 2px #f5c45133; animation: tryon-pulse 1s ease-in-out infinite; }
.tryon-light.is-live i { background: #5fe08f; box-shadow: 0 0 0 2px #5fe08f33, 0 0 6px #5fe08f99; animation: tryon-breathe 2.4s ease-in-out infinite; }
.tryon-light.is-rec i { background: #ff4d4f; box-shadow: 0 0 0 2px #ff4d4f33, 0 0 6px #ff4d4f99; animation: tryon-pulse 1.2s ease-in-out infinite; }
.tryon-light.is-error i { background: #ff4d4f; box-shadow: 0 0 0 2px #ff4d4f33; }
.tryon-light.is-stopping i { background: #ffffff8c; animation: tryon-pulse .8s ease-in-out infinite; }
@keyframes tryon-breathe { 50% { box-shadow: 0 0 0 3px #5fe08f1f, 0 0 9px #5fe08fcc; } }
/* 手机计时：紧跟状态灯排在左侧（不再绝对居中，避免压住右侧工具），下方细条是本次预留时长的剩余比例。 */
.tryon-timer { display: flex; flex: none; flex-direction: column; align-items: center; gap: 2px; min-width: 62px; padding: 4px 10px 5px; color: #fff; background: #0000006b; border-radius: 12px; backdrop-filter: blur(10px); pointer-events: none; }
.tryon-timer span { font-size: 16px; font-weight: 600; line-height: 1.1; letter-spacing: .04em; font-variant-numeric: tabular-nums; }
.tryon-timer b { display: block; width: 100%; height: 2px; overflow: hidden; background: #ffffff33; border-radius: 1px; }
.tryon-timer em { display: block; height: 100%; background: currentColor; transform-origin: left center; transition: transform .5s linear; }
.tryon-timer.is-ok { color: #fff; }
.tryon-timer.is-ok em { background: #5fe08f; }
.tryon-timer.is-low { color: #f5c451; }
.tryon-timer.is-urgent { color: #ff6b6b; animation: tryon-pulse 1s ease-in-out infinite; }
.tryon-timer.is-wait { color: #f5c451; }
.tryon-timer.is-wait span { font-size: 14px; }
@media (max-width: 380px) { .tryon-tools .camera-tool.ant-btn { width: 38px; font-size: 18px; } }
/* 跟着摆：图标加文字的工具按钮；底部一排动作缩略图，选中的描边。 */
.tryon-tools .tryon-follow-tool.ant-btn { display: inline-flex; gap: 4px; align-items: center; width: auto; padding: 0 10px; font-size: 13px; }
.tryon-follow-tool.ant-btn .anticon { font-size: 16px; }
.tryon-follow-tool.on.ant-btn { color: #9fe8c3; background: var(--cam-glass); }
.tryon-follow-strip { display: flex; flex-direction: column; align-items: center; gap: 4px; pointer-events: auto; }
.tryon-follow-strip small { font-size: 11px; color: var(--cam-soft); text-shadow: 0 1px 4px #0009; }
.tryon-follow-row { display: flex; gap: 8px; max-width: 100%; padding: 2px; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none; }
.tryon-follow-row::-webkit-scrollbar { display: none; }
.tryon-follow-item.ant-btn { display: flex; flex: 0 0 60px; flex-direction: column; align-items: center; gap: 3px; height: auto; padding: 0; color: var(--cam-fg); scroll-snap-align: start; }
.tryon-follow-item.ant-btn:hover { color: var(--cam-fg); background: none; }
.tryon-follow-thumb { display: block; width: 48px; height: 64px; overflow: hidden; border-radius: 10px; box-shadow: 0 0 0 1px #ffffff33; }
.tryon-follow-item.on .tryon-follow-thumb { box-shadow: 0 0 0 2px #9fe8c3; }
.tryon-follow-item b { max-width: 60px; overflow: hidden; font-size: 11px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 1px 4px #0009; }
@media (prefers-reduced-motion: reduce) { .tryon-light i, .tryon-timer { animation: none !important; } }
.tryon-recording-status { position: absolute; left: 12px; top: 66px; z-index: 10; padding: 6px 10px; font-size: 12px; color: #ffd9d2; font-variant-numeric: tabular-nums; background: #261511cc; border-radius: 8px; }
.tryon-recording-status i { display: inline-block; width: 8px; height: 8px; margin-right: 7px; background: #ff5a4e; border-radius: 50%; animation: tryon-pulse 1s ease-in-out infinite; }
.tryon-recording-status small { display: block; margin-top: 2px; font-size: 11px; color: #f6d9d1; }

/* 底部控件 */
.tryon-dock { position: absolute; left: 0; right: 0; bottom: 0; z-index: 10; display: flex; flex-direction: column; gap: 8px; padding: 36px 20px 14px; background: linear-gradient(0deg, #000a, #0000); pointer-events: none; }
.tryon-dock.is-loading { visibility: hidden; }
/* 桌面右下角是助手表情球，切镜头按钮让开它。 */
@media (min-width: 768px) { .tryon-dock { padding-right: 92px; } }
.tryon-dock :is(.ant-btn, .ant-segmented, .ant-alert) { pointer-events: auto; }
.tryon-notice-area { display: flex; flex-direction: column; align-items: center; gap: 8px; min-height: 20px; }
.tryon-notice { display: flex; flex-direction: column; align-items: center; gap: 6px; max-width: min(100%, 420px); padding: 10px 14px; color: #fff; text-align: center; background: #101714c7; border-radius: 12px; backdrop-filter: blur(12px); pointer-events: auto; }
.tryon-notice strong { font-size: 14px; font-weight: 500; }
.tryon-notice small { font-size: 12px; line-height: 1.6; color: #d7e3dc; }
.tryon-notice p { margin: 0; font-size: 13px; line-height: 1.6; }
.tryon-notice.is-error { color: #5e3a0c; background: #fff7e8; }
.tryon-notice.is-offer strong { font-size: 16px; color: #9fe8c3; }
.tryon-steps { display: flex; gap: 14px; margin: 2px 0; padding: 0; list-style: none; }
.tryon-steps li { display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 11px; color: #ffffff80; transition: color .3s ease; }
.tryon-steps i { width: 7px; height: 7px; background: #ffffff4d; border-radius: 50%; transition: background .3s ease, transform .3s var(--ease-out); }
.tryon-steps .done { color: #d7e3dc; }
.tryon-steps .done i { background: #9fe8c3; }
.tryon-steps .current { color: #fff; }
.tryon-steps .current i { background: #fff; transform: scale(1.35); animation: tryon-pulse 1s ease-in-out infinite; }
.tryon-start-hint { max-width: 56ch; margin: 0; font-size: 12px; line-height: 1.6; color: var(--cam-soft); text-align: center; text-shadow: 0 1px 4px #0009; }
.is-cover .tryon-start-hint { text-shadow: none; }
.is-cover .tryon-topbar, .is-cover .tryon-dock { background: none; }
.tryon-start-hint.active { color: #bff0d5; }
.tryon-pose-check { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; font-size: 13px; color: #fff; background: #101714b3; border-radius: 16px; backdrop-filter: blur(10px); }
.tryon-pose-check.is-ready :deep(.anticon) { color: #7fe3a6; }
.tryon-pose-check.is-adjust :deep(.anticon) { color: #f2d28b; }
.tryon-pose-check.is-tip :deep(.anticon) { color: #ffffffb3; }
.tryon-pose-check.is-ready { box-shadow: 0 0 0 1px #9fe8c366; }
/* 站远了画面中央已有大字，底部这行只留给读屏，避免两处同时抢眼。 */
.tryon-pose-check.is-far { opacity: 0; }
.tryon-notice.is-away strong { color: #f2d28b; }

.tryon-controls { pointer-events: auto; display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto minmax(0, 1fr) auto; grid-template-areas: "hist mode . shut . flip"; align-items: center; gap: 14px; }
.tryon-selection-row { display: contents; }
.tryon-current.ant-btn { display: none; }
.tryon-end.ant-btn { grid-column: 5; justify-self: end; min-height: 40px; border-radius: 20px; }
.tryon-mode { grid-area: mode; justify-self: center; }
.tryon-slot-history { grid-area: hist; }
.tryon-slot-shutter { grid-area: shut; justify-self: center; }
.tryon-slot-flip { grid-area: flip; justify-self: end; }
.tryon-mode :deep(.ant-segmented) { padding: 0; color: #ffffffb3; background: transparent; }
.tryon-mode :deep(.ant-segmented-thumb), .tryon-mode :deep(.ant-segmented-item-selected) { color: #17211c; background: #fffffff0; }
.tryon-mode :deep(.ant-segmented-item:hover:not(.ant-segmented-item-selected)) { color: #fff; }
.tryon-mode :deep(.ant-segmented-item-label) { min-height: 30px; padding-inline: 14px; font-size: 13px; line-height: 30px; }
.tryon-mode :deep(.ant-segmented-item-disabled) { color: #ffffff66; }
.tryon-history-thumb.ant-btn { display: grid; place-items: center; width: 52px; height: 52px; padding: 0; overflow: hidden; font-size: 20px; color: var(--cam-fg); background: var(--cam-glass); border: 2px solid var(--cam-edge); border-radius: 12px; }
.tryon-history-thumb.ant-btn:hover { color: var(--cam-fg); background: var(--cam-glass-hover); border-color: var(--cam-fg); }
.tryon-history-thumb.bump { animation: tryon-bump .38s var(--ease-out); }
.tryon-history-thumb img { width: 100%; height: 100%; object-fit: cover; }
.tryon-flip.ant-btn { width: 52px; height: 52px; font-size: 20px; color: #fff; background: #ffffff26; border: 0; transition: transform .35s var(--ease-out), background .2s ease; }
.tryon-flip.ant-btn:not(:disabled):hover { color: #fff; background: #ffffff40; }
.tryon-flip.ant-btn:not(:disabled):active { transform: rotate(180deg); }
.tryon-flip.ant-btn:disabled { color: #ffffff59; background: #ffffff14; }
.phase-cover .tryon-mode, .phase-cover .tryon-slot-shutter, .phase-cover .tryon-slot-flip,
.phase-off .tryon-mode, .phase-off .tryon-slot-shutter, .phase-off .tryon-slot-flip { visibility: hidden; }
.tryon-recording-error { width: min(100%, 420px); }

.tryon-info-copy { max-width: 30ch; margin: 8px 0 0; font-size: 13px; line-height: 1.8; }
.tryon-more { display: flex; flex-direction: column; gap: 8px; width: min(280px, 72vw); }
.tryon-more .ant-btn { display: flex; align-items: center; gap: 8px; text-align: left; }
.tryon-more-aspect { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--muted-strong); }
.tryon-more .tryon-info-copy { max-width: none; font-size: 12px; color: var(--muted-strong); }
.tryon-clear.ant-btn { display: none; }
/* 简洁模式：只留快门、结束、拍摄状态和必要的警告。 */
.is-clean .tryon-rail-slot, .is-clean .tryon-start-hint, .is-clean .tryon-pose-check, .is-clean .tryon-mode,
.is-clean .tryon-current.ant-btn, .is-clean .tryon-clear.ant-btn, .is-clean .tryon-slot-history { display: none !important; }
.is-clean.phase-preview .tryon-status, .is-clean.phase-cover .tryon-status, .is-clean.phase-off .tryon-status { display: none; }
.is-clean .tryon-viewfinder { opacity: 0; }
.is-clean .tryon-follow-strip { display: none; }
.tryon-health { display: flex; flex-direction: column; gap: 6px; max-width: min(300px, calc(100vw - 44px)); }
.tryon-health > p { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 8px; margin: 0; font-size: 13px; line-height: 1.7; font-variant-numeric: tabular-nums; }
.tryon-health > p.tryon-info-copy { display: block; margin-bottom: 4px; color: var(--muted-strong); }
.tryon-health > .ant-btn { align-self: flex-start; }
.tryon-health-tool { position: relative; }
.tryon-health-tool.is-good { color: #52c41a; }
.tryon-health-tool.is-fair { color: #faad14; }
.tryon-health-tool.is-poor, .tryon-health-tool.is-offline { color: #ff4d4f; }
.tryon-health-dot { position: absolute; top: 7px; right: 7px; width: 6px; height: 6px; border-radius: 50%; background: var(--accent, #1677ff); animation: tryon-health-pulse 1.2s ease-in-out infinite; }
@keyframes tryon-health-pulse { 50% { opacity: .3; } }
@media (prefers-reduced-motion: reduce) { .tryon-health-dot { animation: none; } }

/* 抽屉与历史（内容沿用） */
.tryon-picker-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; padding-bottom: env(safe-area-inset-bottom); font-size: 13px; color: var(--muted-strong); }
.tryon-paid-notice { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; font-size: 13px; color: var(--accent); }
.tryon-history-item { display: grid; grid-template-columns: 140px minmax(0, 1fr); gap: 16px; padding: 20px 0; border-bottom: 1px solid var(--line); }
.tryon-history-item > img { width: 140px; max-height: 200px; object-fit: contain; background: var(--surface-alt); border-radius: 8px; }
.tryon-history-item p { margin: 8px 0; font-size: 12px; line-height: 1.7; color: var(--muted-strong); }
.tryon-history-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.tryon-pending-media { padding: 16px; font-size: 12px; color: var(--muted-strong); background: var(--surface-alt); }
.tryon-import { display: flex; flex-direction: column; gap: 14px; }
.tryon-import-thumb { align-self: center; width: 112px; height: 112px; object-fit: contain; border-radius: 12px; background: var(--surface-alt); }
.tryon-import-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.tryon-import-card.ant-btn { display: flex; flex-direction: column; align-items: flex-start; justify-content: flex-start; gap: 6px; height: auto; min-height: 104px; padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); color: var(--ink); box-shadow: none; text-align: left; white-space: normal; }
.tryon-import-card.ant-btn b { font-size: 15px; font-weight: 600; line-height: 1.4; }
.tryon-import-card.ant-btn small { font-size: 12px; line-height: 1.6; color: var(--muted-strong); }
html .tryon-import-card.ant-btn:not(:disabled):hover, .tryon-import-card.ant-btn:focus-visible { border-color: var(--ink); color: var(--ink); background: var(--surface); }
.tryon-import-card.is-busy.ant-btn { border-color: var(--ink); background: var(--surface); color: var(--ink); cursor: progress; }
.tryon-import-card.is-busy.ant-btn small { color: var(--ink); }
.tryon-import-error { margin: 0; font-size: 13px; color: var(--danger); }
.tryon-import-where { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13px; color: var(--muted-strong); }
.tryon-import-role { width: 100%; }
.tryon-modal-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px; margin-top: 24px; }
@media (max-width: 420px) { .tryon-import-cards { grid-template-columns: 1fr; } .tryon-import-card.ant-btn { min-height: 0; } }
.tryon-session-history { padding: 8px 0; font-size: 12px; color: var(--muted-strong); }

/* 平板：侧栏隐藏、底部导航仍在，舞台让出导航高度。 */


/* 手机相机模式：选衣收进底部抽屉，控件分行。 */
@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .tryon-controls { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); grid-template-areas: "sel sel sel" "mode mode mode" "hist shut flip"; gap: 8px 12px; }
  .tryon-selection-row { display: flex; grid-area: sel; align-items: center; gap: 8px; min-width: 0; }
  .tryon-end.ant-btn { flex: none; min-height: 44px; background: #ffffffeb; }
  .tryon-current.ant-btn { display: flex; flex: 1; align-items: center; gap: 10px; min-width: 0; height: 52px; padding: 5px 12px 5px 6px; color: var(--cam-fg); text-align: left; white-space: normal; background: var(--cam-glass); border: 0; border-radius: 26px; backdrop-filter: blur(10px); }
  .tryon-current.ant-btn:hover { color: var(--cam-fg); background: var(--cam-glass-hover); }
  .tryon-current-image, .tryon-current-placeholder { flex: none; width: 42px; height: 42px; overflow: hidden; object-fit: contain; background: #ffffffe6; border-radius: 50%; }
  .tryon-current-placeholder { display: grid; place-items: center; font-size: 18px; color: #1f5c45; }
  .tryon-current-image :deep(canvas) { width: 100%; height: 100%; object-fit: contain; }
  .tryon-current-copy { display: flex; flex: 1; flex-direction: column; gap: 1px; min-width: 0; }
  .tryon-current-copy strong, .tryon-current-copy small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tryon-current-copy strong { font-size: 13px; font-weight: 500; }
  .tryon-current-copy small { font-size: 11px; color: var(--cam-soft); }
  .tryon-current-arrow { flex: none; font-size: 11px; color: var(--cam-soft); }
  .tryon-clear.ant-btn { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 40px; height: 40px; color: var(--cam-fg); background: var(--cam-glass); border-color: transparent; backdrop-filter: blur(10px); }
  .tryon-clear.ant-btn:not(:disabled):hover { color: var(--cam-fg); background: var(--cam-glass-hover); border-color: transparent; }
}

/* 手机：系统相机式全屏。 */
@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .tryon-page { position: fixed; inset: 0; z-index: 40; width: 100vw; height: 100dvh; min-height: 0; max-width: none; background: #000; overscroll-behavior: none; }
  .tryon-body, .tryon-stage-area { display: block; height: 100%; }
  .tryon-topbar { padding: calc(env(safe-area-inset-top) + 4px) 6px 22px; }
  .tryon-recording-status { top: calc(env(safe-area-inset-top) + 56px); }
  .tryon-dock { padding: 44px 16px calc(env(safe-area-inset-bottom) + 12px); }
  .tryon-viewfinder { inset: 14% 8% 38%; }
  .tryon-stage-cover { padding: calc(env(safe-area-inset-top) + 64px) 24px 200px; }
  .tryon-cover-frame { inset: calc(env(safe-area-inset-top) + 64px) 20px 196px; }
  .tryon-stage-cover h2 { font-size: 20px; }
  .tryon-stage-cover p { font-size: 13px; }
  .tryon-start-hint { font-size: 11px; }
  .tryon-steps { gap: 10px; }
  .tryon-history-item { grid-template-columns: 100px minmax(0, 1fr); gap: 12px; }
  .tryon-history-item > img { width: 100px; max-height: 150px; }
  .tryon-history-actions .ant-btn { padding-inline: 8px; font-size: 12px; }
}
@media (max-width: 767px) and (max-height: 650px) {
  .tryon-history-thumb.ant-btn, .tryon-flip.ant-btn { width: 46px; height: 46px; }
  .tryon-dock { gap: 4px; padding-top: 24px; }
  .tryon-controls { row-gap: 4px; }
  .tryon-current.ant-btn { height: 46px; }
  .tryon-current-image, .tryon-current-placeholder { width: 36px; height: 36px; }
}
/* 封面按实际高度排列顶栏、档位和选衣区；开镜后的控件仍浮在画面上。 */
@media (max-width: 767px), (max-height: 500px) and (pointer: coarse) {
  .tryon-stage.is-cover { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
  .is-cover .tryon-topbar { position: relative; grid-row: 1; padding: calc(env(safe-area-inset-top) + 4px) 6px 4px; }
  .is-cover .tryon-stage-cover { position: relative; grid-row: 2; min-height: 0; overflow-y: auto; align-items: safe center; padding: 8px 16px; }
  .is-cover .tryon-cover-frame { inset: 4px 12px; }
  .is-cover .tryon-dock { position: static; grid-row: 3; width: auto; padding: 4px 16px calc(env(safe-area-inset-bottom) + 12px); }
  .is-cover .tryon-notice-area { position: static; width: auto; align-items: center; }
  .is-cover .tryon-controls { grid-template: 'sel' auto / minmax(0, 1fr); }
  .is-cover :is(.tryon-mode, .tryon-slot-history, .tryon-slot-shutter, .tryon-slot-flip) { display: none; }
}
@media (max-height: 500px) {
  .is-cover .tryon-camera-symbol { display: none; }
  .is-cover .tryon-cover-body { gap: 6px; }
}
/* 手机横屏：控件立到右侧，和系统相机一致。 */
@media (max-height: 500px) and (pointer: coarse) {
  .tryon-dock { left: auto; top: 0; width: 210px; padding: calc(env(safe-area-inset-top) + 8px) calc(env(safe-area-inset-right) + 10px) 8px 28px; justify-content: center; background: linear-gradient(270deg, #000a, #0000); }
  .tryon-notice-area { position: fixed; left: 12px; bottom: 10px; width: calc(100vw - 240px); align-items: flex-start; }
  .tryon-topbar { padding-right: 216px; }
  .tryon-controls { grid-template-columns: 1fr auto 1fr; grid-template-areas: "sel sel sel" "mode mode mode" "hist shut flip"; }
}

/* 开机：像光圈打开，从中心圆形展开，同时由虚变实。 */
@keyframes tryon-lens-open { from { clip-path: circle(0 at 50% 46%); filter: blur(14px) brightness(1.3); transform: scale(1.06); } 60% { filter: blur(0) brightness(1); } to { clip-path: circle(110% at 50% 46%); } }
@keyframes tryon-flip { 50% { opacity: .35; filter: blur(12px); transform: perspective(900px) rotateY(80deg); } }
@keyframes tryon-develop { from { filter: blur(16px) brightness(1.3) saturate(.6); } }
@keyframes tryon-scan { to { top: calc(100% - 2px); } }
@keyframes tryon-wear { from { top: 0; } 80% { opacity: 1; } to { top: 100%; opacity: 0; } }
@keyframes tryon-wear-tint { from { transform: scaleY(0); } 70% { opacity: 1; } to { transform: scaleY(1); opacity: 0; } }
@keyframes tryon-flash { 0% { opacity: .85; } 100% { opacity: 0; } }
@keyframes tryon-fly { to { transform: translate(calc(-50% + var(--fly-x)), calc(-50% + var(--fly-y))) scale(.12); opacity: .7; } }
@keyframes tryon-fade-in { from { opacity: 0; } }
@keyframes tryon-fade-out { to { opacity: 0; } }
@keyframes tryon-pulse { 50% { opacity: .35; } }
@keyframes tryon-bump { 40% { transform: scale(1.14); } }

.tryon-iris-leave-active { transition: opacity .55s ease, transform .55s var(--ease-out); }
.tryon-iris-leave-to { opacity: 0; transform: scale(1.12); }
.tryon-fade-enter-active, .tryon-fade-leave-active { transition: opacity .25s ease; }
.tryon-fade-enter-from, .tryon-fade-leave-to { opacity: 0; }
.tryon-rise-enter-active, .tryon-rise-leave-active { transition: opacity .2s ease, transform .2s var(--ease-out); }
.tryon-rise-enter-from { opacity: 0; transform: translateY(8px); }
.tryon-rise-leave-to { opacity: 0; transform: translateY(-4px); }

@media (prefers-reduced-motion: reduce) {
  .tryon-page *, .tryon-page :deep(*) { animation: none !important; scroll-behavior: auto !important; transition: none !important; }
  .tryon-flash, .tryon-sweep, .tryon-scan { display: none; }
}
</style>
