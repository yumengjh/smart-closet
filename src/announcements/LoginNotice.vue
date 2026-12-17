<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import './notice.css'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import NoticeButton from './NoticeButton.vue'
import NoticeGlyph from './NoticeGlyph.vue'
import NoticeLayer from './NoticeLayer.vue'
import { announcementApi } from './api'
import { vNoticeImpression } from './impression'
import { currentPlatform, tracker } from './runtime'
import { LOGIN_FREQUENCY, loginShown, loginVisible, readLoginMemory, writeLoginMemory, actionTarget, type Notice } from './slots'

/**
 * 登录、注册、找回密码页的公告（设计 4.1 LOGIN）：屏幕顶部居中的横幅（用户 2026-12-17 要求，脱离文档流，不挤表单）。
 * 横幅只显示标题；点开看全文（手机底部抽屉、电脑居中弹窗），点开算“阅读”；× 算关闭。
 * 没登录没有服务端记录，频率由浏览器 localStorage（yuda.notice.v1）记；只有次数没有人数，登录页上报按地址摘要限流。
 */
const notice = ref<Notice | null>(null)
const open = ref(false)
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
      <div v-if="notice" v-notice-impression="{ notice, slot: 'LOGIN' }" class="ln" :class="{ important: notice.level === 'IMPORTANT' }" :data-notice-level="notice.level" role="region" aria-label="公告">
        <button type="button" class="ln-main" @click="show">
          <span class="ln-icon"><NoticeGlyph :level="notice.level" :size="14" /></span>
          <span class="ln-title">{{ notice.title }}</span>
          <svg class="ln-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
        <button v-if="notice.closable" type="button" class="ln-close" aria-label="关闭这条公告" @click="dismiss"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </div>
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
.ln { position: fixed; z-index: 45; top: calc(env(safe-area-inset-top, 0px) + 14px); left: 50%; display: flex; align-items: center; box-sizing: border-box; width: max-content; max-width: min(560px, calc(100vw - 24px)); height: 40px; border-radius: 20px;
  background: color-mix(in srgb, var(--surface) 86%, transparent); color: var(--ink); box-shadow: 0 0 0 1px var(--line), 0 10px 28px -14px #00000040; backdrop-filter: blur(14px) saturate(1.4); -webkit-backdrop-filter: blur(14px) saturate(1.4); transform: translateX(-50%); }
.ln.important { background: color-mix(in srgb, var(--warning-bg) 92%, transparent); }
.ln-main { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; height: 40px; padding: 0 12px 0 6px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.ln-icon { display: flex; flex: none; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: var(--nt-bg); color: var(--nt-fg); }
.ln-title { flex: 1; min-width: 0; overflow: hidden; font-size: 13px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.ln-arrow { flex: none; color: var(--muted-subtle); }
.ln-close { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 40px; margin-left: -8px; padding: 0; border: 0; background: none; color: var(--muted); cursor: pointer; }
.ln-main:focus-visible, .ln-close:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; border-radius: 20px; }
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
