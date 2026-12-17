<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import './notice.css'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import NoticeButton from './NoticeButton.vue'
import NoticeLayer from './NoticeLayer.vue'
import { announcementApi } from './api'
import NoticeStrip from './NoticeStrip.vue'
import { currentPlatform, tracker } from './runtime'
import { LOGIN_FREQUENCY, loginShown, loginVisible, readLoginMemory, writeLoginMemory, actionTarget, type Notice } from './slots'

/**
 * 登录、注册、找回密码页的公告（设计 4.1 LOGIN）：屏幕顶部居中的横幅（脱离文档流，不挤表单），样子与登录后的顶部横幅完全一致（同一个 NoticeStrip，跑马灯、悬浮样式都在里面）。
 * 横幅只显示标题；点开看全文（手机底部抽屉、电脑居中弹窗），点开算“阅读”；× 算关闭。
 * 没登录没有服务端记录，频率由浏览器 localStorage（yuda.notice.v1）记；只有次数没有人数，登录页上报按地址摘要限流。
 */
const notice = ref<Notice | null>(null)
const open = ref(false)
const items = computed(() => notice.value ? [notice.value] : [])
const hasAction = computed(() => actionTarget(notice.value?.action?.url).kind !== 'none')
const phoneQuery = window.matchMedia('(max-width: 767px)'), phone = ref(phoneQuery.matches)
const onMedia = () => { phone.value = phoneQuery.matches }
onMounted(async () => {
  phoneQuery.addEventListener('change', onMedia)
  try {
    const [first] = await announcementApi.login(currentPlatform())
    if (first && loginVisible(first, readLoginMemory(), Date.now(), LOGIN_FREQUENCY)) { notice.value = first; writeLoginMemory(first, loginShown(first, Date.now())) }
  } catch { /* 公告拿不到就不显示，不影响登录 */ }
})
onUnmounted(() => phoneQuery.removeEventListener('change', onMedia))
const event = (type: 'READ' | 'DISMISS') => { if (notice.value) tracker.track({ id: notice.value.id, contentVersion: notice.value.contentVersion, slot: 'LOGIN', type }) }
function show() { open.value = true; event('READ') }
function dismiss() {
  const n = notice.value; if (!n) return
  event('DISMISS'); writeLoginMemory(n, { ...loginShown(n, Date.now()), dismissed: true }); open.value = false; notice.value = null
}
</script>
<template>
  <Teleport to="body">
    <Transition name="ln-in">
      <div v-if="notice" class="ln"><NoticeStrip :items="items" slot-key="LOGIN" @open="show" @dismiss="dismiss" /></div>
    </Transition>
  </Teleport>
  <NoticeLayer :open="open && !!notice" :variant="phone ? 'sheet' : 'center'" labelledby="login-notice-title" width="min(440px, calc(100vw - 40px))" @dismiss="open = false">
    <template v-if="notice">
      <div class="ln-scroll"><NoticeBody :notice="notice" title-id="login-notice-title" /></div>
      <footer class="ln-foot">
        <NoticeActionButton v-if="hasAction" :notice="notice" slot-key="LOGIN" @done="open = false" />
        <NoticeButton :variant="hasAction ? 'text' : 'primary'" @click="open = false">知道了</NoticeButton>
      </footer>
    </template>
  </NoticeLayer>
</template>
<style scoped>
.ln { position: fixed; z-index: 45; top: calc(env(safe-area-inset-top, 0px) + 14px); left: 50%; width: min(560px, calc(100vw - 24px)); transform: translateX(-50%); }
.ln-in-enter-active { transition: opacity 320ms var(--notice-out), transform 420ms var(--notice-spring); }
.ln-in-leave-active { transition: opacity 180ms ease-in, transform 180ms ease-in; }
.ln-in-enter-from, .ln-in-leave-to { opacity: 0; transform: translate(-50%, -14px) scale(.96); }
.ln-scroll { flex: 1; min-height: 0; padding: 20px 20px 16px; overflow-y: auto; overscroll-behavior: contain; }
.ln-foot { flex: none; display: flex; flex-direction: column; gap: 4px; padding: 12px 20px; background: var(--surface); box-shadow: inset 0 1px 0 var(--line); }
.ln-foot > :deep(.nbtn) { width: 100%; }
@media (max-width: 767px) { .ln-scroll { padding: 4px 18px 16px; } .ln-foot { padding: 12px 18px calc(12px + env(safe-area-inset-bottom)); } }
@media (prefers-reduced-motion: reduce) {
  .ln-in-enter-active, .ln-in-leave-active { transition: opacity 150ms linear !important; }
  .ln-in-enter-from, .ln-in-leave-to { transform: translateX(-50%); }
}
</style>
