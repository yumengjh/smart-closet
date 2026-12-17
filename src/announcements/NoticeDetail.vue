<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import NoticeButton from './NoticeButton.vue'
import NoticeLayer from './NoticeLayer.vue'
import { useAnnouncementStore } from './store'
import { actionTarget } from './slots'

/** 公告详情：手机是底部抽屉（可下拉关闭），电脑是居中弹窗。打开时的“阅读”由 store.openDetail 上报。挂在 ClosetShell 里，一处打开。 */
const store = useAnnouncementStore()
const phoneQuery = window.matchMedia('(max-width: 767px)'), phone = ref(phoneQuery.matches)
const onMedia = () => { phone.value = phoneQuery.matches }
onMounted(() => phoneQuery.addEventListener('change', onMedia))
onUnmounted(() => phoneQuery.removeEventListener('change', onMedia))
// 关闭动画期间内容还要留着，所以记住最后一次的公告。
const current = ref(store.detail)
watch(() => store.detail, value => { if (value) current.value = value })
const open = computed(() => Boolean(store.detail))
const hasAction = computed(() => actionTarget(current.value?.notice.action?.url).kind !== 'none')
</script>
<template>
  <NoticeLayer :open="open" :variant="phone ? 'sheet' : 'center'" labelledby="notice-detail-title" width="min(480px, calc(100vw - 40px))" @dismiss="store.closeDetail()">
    <template v-if="current">
      <div class="nd-scroll">
        <NoticeBody :notice="current.notice" title-id="notice-detail-title" />
      </div>
      <footer class="nd-foot">
        <NoticeActionButton v-if="hasAction" :notice="current.notice" :slot-key="current.slot" @done="store.closeDetail()" />
        <NoticeButton :variant="hasAction ? 'text' : 'primary'" @click="store.closeDetail()">知道了</NoticeButton>
      </footer>
    </template>
  </NoticeLayer>
</template>
<style scoped>
.nd-scroll { flex: 1; min-height: 0; padding: 20px 20px 16px; overflow-y: auto; overscroll-behavior: contain; }
.nd-foot { flex: none; display: flex; flex-direction: column; gap: 4px; padding: 12px 20px; background: var(--surface); box-shadow: inset 0 1px 0 var(--line); }
.nd-foot > :deep(.nbtn) { width: 100%; }
@media (max-width: 767px) { .nd-scroll { padding: 4px 18px 16px; } .nd-foot { padding: 12px 18px calc(12px + env(safe-area-inset-bottom)); } }
</style>
