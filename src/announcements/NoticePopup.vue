<script setup lang="ts">
import './notice.css'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import NoticeButton from './NoticeButton.vue'
import NoticeGlyph from './NoticeGlyph.vue'
import NoticeLayer from './NoticeLayer.vue'
import NoticeTag from './NoticeTag.vue'
import { useAnnouncementStore } from './store'
import { POPUP_DELAY_MS, actionTarget, noticeDayText, popupDecision, type Notice } from './slots'
import { useClosetStore } from '../stores/closet'
import { canAutoStart, guideSeen } from '../onboarding/tour'
import { guideHeld, guideRunning } from '../onboarding/guideState'

/**
 * 打开弹窗（设计 4.1、A9）：登录后进入主界面约 1.5 秒弹一次，页面排除表与新手指引相同。
 * 强制更新、改密码、新手指引 / 首次体验在场时本次打开不弹，等下次打开，不排队接着弹。
 * 曝光 = 露出满 1 秒；阅读 = 弹窗露出满 2 秒（弹窗本身展示全文）；“知道了”与点遮罩都算关闭，按钮算点击。
 */
const props = defineProps<{ updateRequired: boolean; accountStale: boolean }>()
const store = useAnnouncementStore(), route = useRoute(), closet = useClosetStore()
const shown = ref<Notice | null>(null)
const open = ref(false)
let armTimer: ReturnType<typeof setTimeout> | undefined
let skipped = false
let dwell: ReturnType<typeof setTimeout>[] = []
let onVisible: (() => void) | undefined

const context = () => ({
  pathAllowed: canAutoStart(route.path), updateRequired: props.updateRequired, accountStale: props.accountStale,
  passwordRequired: Boolean(closet.user?.mustChangePassword), guideSeen: guideSeen(), guideRunning: guideRunning.value, guideHeld: guideHeld.value,
})
function arm() {
  clearTimeout(armTimer)
  if (open.value || skipped || !store.popup || !canAutoStart(route.path)) return
  armTimer = setTimeout(fire, POPUP_DELAY_MS)
}
function fire() {
  const notice = store.popup
  if (!notice || open.value) return
  const decision = popupDecision(context())
  if (decision === 'skip') { skipped = true; return }
  if (decision === 'go') show(notice)
}
watch([() => store.popup?.id, () => route.path, guideRunning, guideHeld, () => props.updateRequired, () => props.accountStale, () => closet.user?.mustChangePassword], arm, { immediate: true })
watch(() => closet.user?.username, () => { skipped = false; close(false) })

/** 弹窗露出满 ms 毫秒（页面在后台时不算）后执行。 */
function after(ms: number, run: () => void) {
  dwell.push(setTimeout(() => {
    if (!open.value) return
    if (document.visibilityState === 'visible') { run(); return }
    onVisible = () => { if (document.visibilityState === 'visible' && open.value) { document.removeEventListener('visibilitychange', onVisible!); onVisible = undefined; run() } }
    document.addEventListener('visibilitychange', onVisible)
  }, ms))
}
function show(notice: Notice) {
  shown.value = notice; open.value = true
  store.markPopped(notice)
  after(1000, () => store.impression(notice, 'POPUP'))
  after(2000, () => store.reportRead(notice, 'POPUP'))
}
function close(dismissed: boolean) {
  const notice = shown.value
  dwell.forEach(clearTimeout); dwell = []
  if (onVisible) { document.removeEventListener('visibilitychange', onVisible); onVisible = undefined }
  if (open.value && notice && dismissed) store.dismiss(notice, 'POPUP')
  open.value = false
}
onMounted(arm)
onUnmounted(() => { clearTimeout(armTimer); close(false) })
const hasAction = computed(() => actionTarget(shown.value?.action?.url).kind !== 'none')
const day = computed(() => shown.value ? noticeDayText(shown.value.startsAtMs, Date.now()) : '')
</script>
<template>
  <NoticeLayer :open="open" variant="center" labelledby="np-title" width="min(360px, 100vw - 40px)" max-height="82dvh" @dismiss="close(true)">
    <div v-if="shown" class="np" :data-notice-level="shown.level">
      <div class="np-scroll">
        <div class="np-media np-st" style="--i: 0">
          <img v-if="shown.imageUrl" class="np-image" :src="shown.imageUrl" alt="" />
          <div v-else class="np-band"><span class="np-badge"><NoticeGlyph :level="shown.level" :size="26" /></span></div>
        </div>
        <div class="np-text">
          <div class="np-meta np-st" style="--i: 1"><NoticeTag :level="shown.level" /><span v-if="day" class="np-day">{{ day }}</span></div>
          <h2 id="np-title" class="np-title np-st" style="--i: 1">{{ shown.title }}</h2>
          <NoticeBody :notice="shown" bare class="np-body np-st" style="--i: 2" />
        </div>
      </div>
      <div class="np-actions np-st" style="--i: 3">
        <NoticeActionButton v-if="hasAction" :notice="shown" slot-key="POPUP" block @done="close(false)" />
        <NoticeButton :variant="hasAction ? 'text' : 'primary'" block @click="close(true)">知道了</NoticeButton>
      </div>
      <button type="button" class="np-x" aria-label="关闭这条公告" @click="close(true)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
    </div>
  </NoticeLayer>
</template>
<style scoped>
.np { display: flex; flex: 1; flex-direction: column; min-height: 0; max-height: inherit; }
.np-scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.np-image { display: block; width: 100%; max-height: 240px; background: var(--surface-alt); object-fit: contain; }
.np-band { display: flex; align-items: center; justify-content: center; height: 76px; background: linear-gradient(to bottom, var(--nt-bg), var(--surface)); color: var(--nt-fg); }
.np-badge { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 50%; background: var(--surface); }
.np-text { padding: 14px 22px 8px; }
.np-meta { display: flex; align-items: center; gap: 8px; min-height: 18px; }
.np-day { color: var(--muted); font-size: 12px; }
.np-title { margin: 8px 0 10px; font-size: 19px; font-weight: 650; line-height: 1.4; overflow-wrap: anywhere; }
.np-body { --nb-text: 14px; --nb-leading: 1.75; }
.np-actions { flex: none; display: flex; flex-direction: column; gap: 4px; padding: 12px 22px 20px; }
.np-x { position: absolute; top: 12px; right: 12px; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: color-mix(in srgb, var(--surface) 72%, transparent); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); color: var(--ink); cursor: pointer; }
.np-x::after { content: ''; position: absolute; inset: -6px; }
.np-x:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
/* 进入：配图或色带、文字、按钮依次淡入并上移 8px，间隔 50ms，每段 240ms。 */
.np-st { animation: notice-rise 240ms var(--notice-out) both; animation-delay: calc(140ms + var(--i, 0) * 50ms); }
@media (prefers-reduced-motion: reduce) { .np-st { animation: notice-fade 150ms linear both !important; animation-delay: 0ms !important; } }
</style>
