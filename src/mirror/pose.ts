/**
 * 百变魔镜的本地姿势识别，和对镜试衣用同一套：画面里没人时提醒并自动结束、跟着摆、语音提示。
 * 关节点只在本页使用，不上报、不保存、不发给实时服务。
 */
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { AbsenceWatch, present, type Absence, type Point } from '../tryon/pose/checks'
import { PoseSampler, poseFailureLabel, type PoseStatus } from '../tryon/pose/sampler'
import { PoseHold, followable, matchScore } from '../tryon/pose/follow'
import { hush, say, voiceOn } from '../tryon/voice'
import { platformRequest, type Pose, type PoseCatalog } from '../services/platform'
import type { MirrorPhase } from './session'

type Options = { phase: Ref<MirrorPhase>; hint: Ref<string>; ratio: () => number; video: () => HTMLVideoElement | undefined; absent: () => void; matched: () => void }
export function useMirrorPose({ phase, hint, ratio, video, absent, matched }: Options) {
  const status = ref<PoseStatus | null>(null), absence = ref<Absence>({ state: 'ok' }), tick = ref(0)
  const poses = ref<Pose[]>([]), open = ref(false), poseId = ref(''), isMatched = ref(false)
  const pose = computed(() => open.value ? poses.value.find(p => p.id === poseId.value) : undefined)
  const away = new AbsenceWatch(), hold = new PoseHold()
  let sampler: PoseSampler | undefined, timer = 0, gone = false
  function frame(points: Point[], at: number) {
    if (pose.value) {
      const state = hold.update(matchScore(pose.value.keypoints, points, ratio()), at)
      isMatched.value = state.matched
      if (state.justMatched) matched()
    }
    if (phase.value !== 'live') return
    absence.value = away.update(present(points), at)
    if (absence.value.state === 'stop') { away.reset(); absence.value = { state: 'ok' }; absent() }
  }
  function begin() {
    timer = 0
    if (gone || sampler || phase.value === 'closed') return
    // 正在连接时先不下载识别文件（约 19 MB），不和画面抢带宽。
    if (['starting', 'queued', 'offered'].includes(phase.value)) { timer = window.setTimeout(begin, 1000); return }
    sampler = new PoseSampler(video)
    sampler.onUnavailable = () => { sampler = undefined }
    sampler.onStatus = value => { if (!gone) status.value = value }
    sampler.onPoints = frame
    sampler.start()
    if (phase.value === 'live') sampler.setRate(2)
  }
  function end() { clearTimeout(timer); timer = 0; sampler?.close(); sampler = undefined; status.value = null; isMatched.value = false; absence.value = { state: 'ok' }; away.reset(); hold.reset(); hush() }
  watch(phase, (now, before) => {
    if (now === 'closed') { end(); return }
    if (now === 'preview' && before === 'opening') { clearTimeout(timer); timer = window.setTimeout(begin, 2000) }
    if (now === 'preview') sampler?.resetRate(5); else if (now === 'live') sampler?.setRate(2)
    if (now !== 'live') { away.reset(); absence.value = { state: 'ok' } }
    if (now !== 'preview') hush()
  })
  function speak() { if (voiceOn.value && phase.value === 'preview') say(hint.value) }
  watch([hint, phase, voiceOn], speak)
  watch(() => absence.value.state, state => { if (state === 'warn' && voiceOn.value) say('画面里没有人，稍后会自动结束') })
  async function load() { try { const { presets } = await platformRequest<PoseCatalog>('/api/ootd/poses'); if (!gone) poses.value = presets.filter(p => followable(p.keypoints)) } catch { /* 没有动作时不显示“跟着摆”。 */ } }
  function toggle() { open.value = !open.value; hold.reset(); isMatched.value = false; if (!poseId.value) poseId.value = poses.value[0]?.id ?? '' }
  function choose(id: string) { poseId.value = id; hold.reset(); isMatched.value = false }
  const stillHere = () => { away.snooze(performance.now()); absence.value = { state: 'ok' } }
  const clock = window.setInterval(() => { tick.value++ }, 1000)
  const text = computed(() => {
    void tick.value
    const s = status.value
    if (!s) return phase.value === 'closed' ? '打开相机后加载' : '等画面稳定后加载'
    if (s.state === 'loading') return `加载中（已等待 ${Math.round((performance.now() - s.since) / 1000)} 秒，首次约 19 MB）`
    if (s.state === 'unavailable') return `不可用：${poseFailureLabel[s.reason]}，不影响使用`
    return `已就绪 · 每秒 ${s.perSecond} 次`
  })
  onBeforeUnmount(() => { gone = true; clearInterval(clock); end() })
  return { status, text, absence, stillHere, poses, open, poseId, pose, matched: isMatched, load, toggle, choose }
}
