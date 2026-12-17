<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { CloseOutlined } from '@ant-design/icons-vue'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import { announcementApi } from './api'
import { vNoticeImpression } from './impression'
import { currentPlatform, tracker } from './runtime'
import { LOGIN_FREQUENCY, loginShown, loginVisible, noticeSummary, parseBody, readLoginMemory, writeLoginMemory, actionTarget, type Notice } from './slots'
import NoticeTag from './NoticeTag.vue'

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
  <section v-if="notice" v-notice-impression="{ notice, slot: 'LOGIN' }" class="ln" aria-label="公告">
    <header class="ln-head">
      <span class="ln-title"><NoticeTag :level="notice.level" /><b>{{ notice.title }}</b></span>
      <a-button v-if="notice.closable" type="text" class="ln-close" aria-label="关闭这条公告" @click="dismiss"><CloseOutlined /></a-button>
    </header>
    <p v-if="!expanded && noticeSummary(notice)" class="ln-summary">{{ noticeSummary(notice) }}</p>
    <NoticeBody v-if="expanded" :notice="notice" bare class="ln-body" />
    <div class="ln-actions">
      <a-button v-if="hasBody" type="link" size="small" class="ln-toggle" @click="toggle">{{ expanded ? '收起' : '展开' }}</a-button>
      <NoticeActionButton v-if="hasAction" :notice="notice" slot-key="LOGIN" type="default" />
    </div>
  </section>
</template>
<style scoped>
.ln { margin-top: 18px; padding: 10px 12px 10px 14px; border-radius: var(--radius-lg); background: var(--surface-alt); box-shadow: 0 0 0 1px var(--line); }
.ln-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ln-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ln-title b { min-width: 0; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.ln-close.ant-btn { flex: none; width: 44px; min-width: 44px; height: 44px; margin: -8px -8px -8px 0; padding: 0; color: var(--muted); }
.ln-summary { margin: 2px 0 0; color: var(--muted-copy); font-size: 13px; line-height: 1.6; }
.ln-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 4px; }
.ln-actions:empty { display: none; }
.ln-toggle { padding-left: 0; }
</style>
