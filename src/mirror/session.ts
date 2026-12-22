/** 百变魔镜的一次镜头会话：开镜头 → 开始 → 中途换玩法 → 结束。计时、排队、心跳都沿用实时试穿的服务端会话，只走标准档。 */
import { computed, onBeforeUnmount, ref, shallowRef, type Ref } from 'vue'
import { TryOnCamera } from '../tryon/camera'
import { emergencyStop, finished, tryOnApi, type Capabilities, type Prepared, type Session } from '../tryon/api'
import { refreshTryOnAccess, tryOnAccess } from '../tryon/access'
import { StartTiming } from '../tryon/startTiming'
import { reportRealtimeStart } from '../services/eta'
import type { StartupStage } from '../tryon/diagnostic'
import { createUuid } from '../domain/id'
import { ApiError } from '../domain/apiError'
import { isTransientRequestFailure } from '../domain/network'
import { accountIsStale, onAccountChange } from '../domain/accountSession'
import { useSwitching } from '../tryon/switching'
import { defaultAspect, presetOf, type AspectValue } from '../tryon/stage'
import { asPrepared, mirrorApi, type SelfPhoto } from './api'
import type { Play } from './plays'

export type MirrorPhase = 'closed' | 'opening' | 'preview' | 'starting' | 'queued' | 'offered' | 'live' | 'stopping'
type Hooks = { live?: () => void; /** 结束前最后一刻，画面还在 */ ending?: () => void; failed?: (error: unknown) => void }
const LOST = '和服务器断开超过 20 秒，已经结束。检查一下网络再开始吧。'

function endedText(s: Session): string {
  switch (s.reason) {
    case 'STARTUP_TIMEOUT': case 'FIRST_FRAME_TIMEOUT': return '等了很久没有画面，已经结束。换个网络再试试。'
    case 'LEASE_EXPIRED': return s.firstFrame ? '这一次的时间到了，可以再来一次。' : '等得太久，已经结束。再点一次开始吧。'
    case 'CLIENT_HEARTBEAT_TIMEOUT': return LOST
    case 'GLOBAL_DISABLED': case 'USER_DISABLED': case 'ACCESS_REVOKED': case 'ACCOUNT_DISABLED': return '镜头功能暂时停用了。'
    case 'START_FAILED': case 'AUTHORIZATION_FAILED': return '没有连上，请稍后再试。'
    default: return ''
  }
}

export function useMirrorSession(host: Ref<HTMLElement | undefined>, hooks: Hooks = {}) {
  const phase = ref<MirrorPhase>('closed'), session = shallowRef<Session>(), error = ref(''), playing = shallowRef<Play>(), changing = ref(false)
  const front = ref(true), sizes = ref<{ local?: number; remote?: number }>({}), stage = ref<StartupStage>(), startedAt = ref(0), now = ref(Date.now())
  let camera: TryOnCamera | undefined, photo: SelfPhoto | undefined, applied: Prepared | undefined
  let attempt = 0, gone = false, pulsing = false, lastPulse = 0, stopping: Promise<void> | undefined, wanted: Play | undefined, working: Promise<void> | undefined
  const switching = useSwitching(() => camera?.video, computed(() => phase.value === 'live'))
  const active = () => Boolean(session.value && !finished(session.value))
  const text = (e: unknown) => e instanceof Error && e.message ? e.message : '没有成功，请稍后再试。'
  const timing = new StartTiming(reportRealtimeStart)
  const fail = (e: unknown) => { timing.finish('FAILED'); startedAt.value = 0; if (gone) return; error.value = text(e); hooks.failed?.(e) }

  const remaining = computed(() => {
    const s = session.value
    if (!s || finished(s)) return 0
    return s.connectedAtMs ? Math.max(0, s.reservedPoints - Math.floor((now.value - s.connectedAtMs) / 1000)) : s.reservedPoints
  })
  const share = computed(() => session.value?.reservedPoints ? Math.min(1, remaining.value / session.value.reservedPoints) : 0)
  const waiting = computed(() => Math.max(0, Math.ceil(((session.value?.deadlineAtMs || 0) - now.value) / 1000)))

  const aspect = ref<AspectValue>(defaultAspect(false))
  /** 只在开始之前能换；换的是本地预览，不计时。 */
  async function setAspect(value: AspectValue) {
    if (value === aspect.value || !['closed', 'preview'].includes(phase.value)) return
    const before = aspect.value
    aspect.value = value; sizes.value = {}
    try { await camera?.setAspect(presetOf(value)) } catch (e) { aspect.value = before; fail(e) }
  }
  async function open(cap: Capabilities | null) {
    if (phase.value !== 'closed' || !host.value) return
    const mine = ++attempt
    phase.value = 'opening'; error.value = ''
    try {
      camera ??= new TryOnCamera(host.value, () => { if (active()) { timing.finish('OK'); startedAt.value = 0; phase.value = 'live'; hooks.live?.(); void pulse() } }, e => { fail(e); void stop() }, s => { stage.value = s; if (active()) void pulse() })
      camera.onSize = (source, width, height) => { sizes.value = { ...sizes.value, [source]: width / height } }
      await camera.setAspect(presetOf(aspect.value))
      await camera.open(undefined, cap?.limits.standardModel)
      if (gone || mine !== attempt || document.hidden) { await camera.release(); if (!gone) phase.value = 'closed'; return }
      front.value = camera.isFront
      phase.value = camera.ready ? 'preview' : 'closed'
    } catch (e) {
      if (mine === attempt) phase.value = 'closed'
      fail(e instanceof DOMException && e.name === 'NotAllowedError' ? new Error('没有镜头权限。请在浏览器设置里允许使用摄像头，再试一次。') : e)
    }
  }
  /** 整张原画，不裁脸：只给脸的话模型会把它当贴纸（提示词调优记录第五轮）。 */
  async function takeSelf(): Promise<string> {
    if (photo && photo.expiresAtMs > Date.now() + 120_000) return photo.id
    const video = camera?.localVideo
    if (!video?.videoWidth) throw new Error('镜头画面还没出来，等一下再试。')
    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight)), canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale)
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('没有拍到照片，再试一次。')), 'image/jpeg', 0.92))
    photo = await mirrorApi.photo(blob)
    return photo.id
  }
  async function prepare(play: Play) { const p = await mirrorApi.prepare(play.id, play.selfPhoto ? await takeSelf() : undefined); return { prepared: asPrepared(p), selfPhoto: p.selfPhoto } }
  const withPhoto = async (sessionId: string, p: { prepared: Prepared; selfPhoto: boolean }): Promise<Prepared> =>
    p.selfPhoto ? { ...p.prepared, referencePath: (await tryOnApi.upstreamReference(sessionId, p.prepared)).referencePath } : p.prepared

  async function connect(s: Session, p: { prepared: Prepared; selfPhoto: boolean }, mine: number) {
    phase.value = 'starting'
    const ready = await withPhoto(s.id, p)
    if (mine !== attempt || gone) return
    await camera!.start(s.id, s.environment, ready, { vendor: 'XMAX', model: s.model })
    applied = ready
  }
  let queued: { prepared: Prepared; selfPhoto: boolean } | undefined
  async function start(play: Play) {
    if (!camera?.ready || !['preview', 'offered'].includes(phase.value)) return
    const mine = ++attempt, offer = phase.value === 'offered' ? session.value : undefined
    phase.value = 'starting'; error.value = ''; stage.value = undefined; photo = offer ? photo : undefined
    try {
      if (offer && queued) {
        startedAt.value = timing.begin('STANDARD')
        const s = await tryOnApi.accept(offer.id)
        if (mine !== attempt || gone) { emergencyStop(s.id); return }
        session.value = s; lastPulse = Date.now()
        await connect(s, queued, mine)
      } else {
        const p = await prepare(play)
        if (mine !== attempt || gone || document.hidden) return
        startedAt.value = timing.begin('STANDARD')
        const s = await tryOnApi.start(p.prepared, createUuid(), 'STANDARD')
        if (mine !== attempt || gone || document.hidden) { emergencyStop(s.id); return }
        session.value = s; playing.value = play; lastPulse = Date.now(); queued = p
        if (s.state === 'QUEUED') { timing.discard(); startedAt.value = 0; phase.value = 'queued'; return }
        if (s.state !== 'RESERVED') throw new Error('另一个页面还在用镜头，先把它结束再来。')
        await connect(s, p, mine)
      }
    } catch (e) { if (mine === attempt) { fail(e); await stop() } }
  }
  /** 连续点几个玩法时只换到最后点的那个；换失败就留在原来的玩法上。 */
  function change(play: Play): Promise<void> {
    wanted = play
    return working ??= (async () => {
      changing.value = true
      try {
        while (wanted && phase.value === 'live') {
          const next = wanted, s = session.value!, before = applied, turn = switching.begin(next.name)
          wanted = undefined
          try {
            const p = await withPhoto(s.id, await prepare(next))
            if (wanted || session.value?.id !== s.id || phase.value !== 'live') continue
            await camera!.change(p)
            try { await tryOnApi.reference(s.id, p) } catch (e) { if (before && session.value?.id === s.id && phase.value === 'live') await camera!.change(before); throw e }
            applied = p; playing.value = next; error.value = ''; switching.sent(turn)
          } catch (e) { switching.clear(turn); if (session.value?.id === s.id && phase.value === 'live') fail(playing.value ? new Error(`没换成「${next.name}」，现在还是「${playing.value.name}」。${text(e)}`) : e) }
        }
      } finally { working = undefined; wanted = undefined; changing.value = false }
    })()
  }
  /** 画面没跟着变时，把现在这个玩法再发一次。 */
  async function resend() {
    const play = playing.value, s = session.value, p = applied
    if (phase.value !== 'live' || working || !play || !p) return
    const turn = switching.begin(play.name)
    try { await camera!.change(p); switching.sent(turn) } catch (e) { switching.clear(turn); if (session.value?.id === s?.id && phase.value === 'live') fail(e) }
  }
  function stop(): Promise<void> {
    return stopping ??= (async () => {
      if (phase.value === 'live') hooks.ending?.()
      timing.finish('CANCELLED'); startedAt.value = 0
      attempt++; wanted = undefined; queued = undefined
      const s = session.value
      phase.value = camera?.ready ? 'stopping' : 'closed'
      if (s && !finished(s)) emergencyStop(s.id)
      await Promise.allSettled([camera?.stop(), s && !finished(s) ? tryOnApi.stop(s.id) : undefined])
      session.value = undefined; applied = undefined; photo = undefined
      if (!gone) { phase.value = camera?.ready ? 'preview' : 'closed'; void refreshTryOnAccess() }
    })().finally(() => { stopping = undefined })
  }
  /** 镜头和画面节点一起丢掉：下次打开时舞台可能是新的元素。 */
  async function close() { await stop(); const old = camera; camera = undefined; await old?.dispose(); if (!gone) { phase.value = 'closed'; sizes.value = {} } }
  async function pulse() {
    const s = session.value
    if (!s || finished(s) || pulsing || stopping || gone || document.hidden) return
    pulsing = true
    const sent = Date.now()
    try {
      const next = await tryOnApi.pulse(s.id, phase.value === 'live', camera?.diagnostic)
      if (gone || session.value?.id !== s.id) return
      lastPulse = sent; session.value = next
      if (finished(next) || ['STOPPING', 'UNKNOWN'].includes(next.state)) { error.value = endedText(next); await stop(); return }
      if (phase.value === 'queued' && next.state === 'OFFERED') phase.value = 'offered'
    } catch (e) {
      if (gone || session.value?.id !== s.id) return
      if (isTransientRequestFailure(e)) { if (Date.now() - lastPulse < 20_000) return; error.value = LOST }
      else if (e instanceof ApiError && e.code === 'TRYON_SESSION_EXPIRED') error.value = endedText({ ...s, reason: s.state === 'WAITING_FRAME' ? 'FIRST_FRAME_TIMEOUT' : 'LEASE_EXPIRED' })
      else fail(e)
      await stop()
    } finally { pulsing = false }
  }
  /** 连接状态面板用：分辨率读播放器，码率和丢包来自实时统计。 */
  const stats = () => camera && phase.value !== 'closed' ? { diagnostic: camera.diagnostic, preview: camera.previewStats, uplink: camera.uplinkStats, received: camera.receivedStats, quality: camera.resultQualityLevel } : undefined
  const setQuality = async (level: 1 | 2 | 4) => { if (phase.value === 'live') await camera?.setResultQualityLevel(level) }
  async function flip() {
    if (!camera?.ready || !['preview', 'live'].includes(phase.value)) return
    try { await camera.switchCamera(); front.value = camera.isFront; photo = undefined } catch (e) { fail(e) }
  }
  /** 上次没有正常结束的会话会占着名额，进来先收掉。 */
  async function recover() {
    try { const { sessions } = await tryOnApi.history(); await Promise.allSettled(sessions.filter(s => !finished(s)).map(s => tryOnApi.stop(s.id))) } catch { /* 开始时服务端会再说明原因 */ }
  }
  function leave() {
    if (phase.value === 'closed') return
    if (active()) { emergencyStop(session.value!.id); error.value = '离开了这个页面，已经自动结束，不再计时。' }
    void close()
  }
  const hidden = () => { if (document.hidden) leave() }
  const clock = window.setInterval(() => { now.value = Date.now() }, 250), beat = window.setInterval(() => { void pulse() }, 3000)
  document.addEventListener('visibilitychange', hidden); window.addEventListener('pagehide', leave)
  const offAccount = onAccountChange(() => { if (accountIsStale()) leave() })
  onBeforeUnmount(() => {
    gone = true; clearInterval(clock); clearInterval(beat); offAccount()
    document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', leave)
    void stop().finally(() => { void camera?.dispose(); void refreshTryOnAccess() })
  })
  return { aspect, setAspect, stats, setQuality, localVideo: () => camera?.localVideo, phase, session, error, playing, changing, front, sizes, stage, startedAt, remaining, share, waiting, access: tryOnAccess, video: () => camera?.video, open, start, change, resend, switching, stop, close, flip, recover }
}
