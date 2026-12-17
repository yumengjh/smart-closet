<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import { useAnnouncementStore } from './store'
import { POPUP_DELAY_MS, actionTarget, popupDecision, type Notice } from './slots'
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
</script>
<template>
  <a-modal :open="open" :footer="null" :closable="false" centered :width="420" :transition-name="''" :mask-transition-name="''" wrap-class-name="notice-popup" :z-index="1500" @cancel="close(true)">
    <NoticeBody v-if="shown" :notice="shown">
      <template #actions>
        <NoticeActionButton v-if="hasAction" :notice="shown" slot-key="POPUP" block @done="close(false)" />
        <a-button :type="hasAction ? 'default' : 'primary'" size="large" block @click="close(true)">知道了</a-button>
      </template>
    </NoticeBody>
  </a-modal>
</template>
<style>
.notice-popup .ant-modal-body { max-height: 78dvh; padding: 16px 18px 18px; overflow-y: auto; }
@media (max-width: 767px) { .notice-popup .ant-modal { max-width: calc(100vw - 20px); } }
</style>
