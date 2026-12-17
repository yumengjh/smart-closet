<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import './notice.css'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import NoticeGlyph from './NoticeGlyph.vue'
import { announcementApi } from './api'
import { vNoticeImpression } from './impression'
import { currentPlatform, tracker } from './runtime'
import { LOGIN_FREQUENCY, loginShown, loginVisible, noticeSummary, parseBody, readLoginMemory, writeLoginMemory, actionTarget, type Notice } from './slots'

/**
 * 登录、注册、找回密码页表单下方的小卡片（设计 4.1 LOGIN）：标题 + 摘要，有正文时可展开（展开算“阅读”）。
 * 没登录没有服务端记录，频率由浏览器 localStorage（yuda.notice.v1）记；只有次数没有人数，登录页上报按地址摘要限流。
 */
const notice = ref<Notice | null>(null)
const expanded = ref(false)
const hasBody = computed(() => parseBody(notice.value?.body).length > 0)
const hasAction = computed(() => actionTarget(notice.value?.action?.url).kind !== 'none')
onMounted(async () => {
  try {
    const [first] = await announcementApi.login(currentPlatform())
    if (first && loginVisible(first, readLoginMemory(), Date.now(), LOGIN_FREQUENCY)) { notice.value = first; writeLoginMemory(first, loginShown(first, Date.now())) }
  } catch { /* 公告拿不到就不显示，不影响登录 */ }
})
const event = (type: 'READ' | 'DISMISS') => { if (notice.value) tracker.track({ id: notice.value.id, contentVersion: notice.value.contentVersion, slot: 'LOGIN', type }) }
function toggle() { expanded.value = !expanded.value; if (expanded.value) event('READ') }
function dismiss() {
  const n = notice.value; if (!n) return
  event('DISMISS'); writeLoginMemory(n, { ...loginShown(n, Date.now()), dismissed: true }); notice.value = null
}
</script>
<template>
  <section v-if="notice" v-notice-impression="{ notice, slot: 'LOGIN' }" class="ln" :data-notice-level="notice.level" aria-label="公告">
    <header class="ln-head">
      <span class="ln-icon"><NoticeGlyph :level="notice.level" :size="16" /></span>
      <b class="ln-title">{{ notice.title }}</b>
      <button v-if="notice.closable" type="button" class="ln-close" aria-label="关闭这条公告" @click="dismiss"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
    </header>
    <div v-if="noticeSummary(notice)" class="ln-fold" :class="{ open: !expanded }"><div class="ln-inner"><p class="ln-summary">{{ noticeSummary(notice) }}</p></div></div>
    <div v-if="hasBody" class="ln-fold" :class="{ open: expanded }" :aria-hidden="!expanded"><div class="ln-inner"><NoticeBody :notice="notice" bare class="ln-body" /></div></div>
    <div v-if="hasBody || hasAction" class="ln-actions">
      <button v-if="hasBody" type="button" class="ln-toggle" :aria-expanded="expanded" @click="toggle">{{ expanded ? '收起' : '展开全文' }}<svg class="ln-chevron" :class="{ up: expanded }" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
      <NoticeActionButton v-if="hasAction" :notice="notice" slot-key="LOGIN" variant="secondary" size="small" />
    </div>
  </section>
</template>
<style scoped>
.ln { margin-top: 18px; padding: 12px 14px; border-radius: 16px; background: var(--surface-alt); animation: notice-rise-6 240ms var(--notice-out) both; }
.ln-head { display: flex; align-items: center; gap: 10px; }
.ln-icon { display: flex; flex: none; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 8px; background: var(--nt-bg); color: var(--nt-fg); }
.ln-title { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.ln-close { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: -8px -10px -8px 0; padding: 0; border: 0; background: none; color: var(--muted); cursor: pointer; }
.ln-fold { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 260ms var(--notice-out); }
.ln-fold.open { grid-template-rows: 1fr; }
.ln-inner { min-height: 0; overflow: hidden; }
.ln-summary { display: -webkit-box; margin: 6px 0 0; overflow: hidden; color: var(--muted-copy); font-size: 13px; line-height: 1.6; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.ln-body { padding-top: 8px; --nb-text: 13px; --nb-leading: 1.7; }
.ln-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 6px; }
.ln-toggle { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; margin: -6px 0; padding: 0; border: 0; background: none; color: var(--muted-strong); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.ln-chevron { transition: transform 260ms var(--notice-out); }
.ln-chevron.up { transform: rotate(180deg); }
.ln-close:focus-visible, .ln-toggle:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 8px; }
@media (prefers-reduced-motion: reduce) { .ln { animation: notice-fade 150ms linear both !important; } .ln-fold, .ln-chevron { transition-duration: 1ms !important; } }
</style>
