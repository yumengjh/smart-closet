<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import NoticeActionButton from './NoticeActionButton.vue'
import NoticeBody from './NoticeBody.vue'
import { useAnnouncementStore } from './store'
import { actionTarget } from './slots'

/** 公告详情：手机是底部抽屉，电脑是居中弹窗。打开时的“阅读”由 store.openDetail 上报。挂在 ClosetShell 里，一处打开。 */
const store = useAnnouncementStore()
const phoneQuery = window.matchMedia('(max-width: 767px)'), phone = ref(phoneQuery.matches)
const onMedia = () => { phone.value = phoneQuery.matches }
onMounted(() => phoneQuery.addEventListener('change', onMedia))
onUnmounted(() => phoneQuery.removeEventListener('change', onMedia))
const current = computed(() => store.detail)
const open = computed(() => Boolean(current.value))
const hasAction = computed(() => actionTarget(current.value?.notice.action?.url).kind !== 'none')
</script>
<template>
  <a-drawer v-if="phone" :open="open" placement="bottom" height="auto" :closable="false" root-class-name="notice-detail-drawer" @close="store.closeDetail()">
    <template v-if="current">
      <NoticeBody :notice="current.notice">
        <template #actions>
          <NoticeActionButton v-if="hasAction" :notice="current.notice" :slot-key="current.slot" block @done="store.closeDetail()" />
          <a-button :type="hasAction ? 'default' : 'primary'" block @click="store.closeDetail()">知道了</a-button>
        </template>
      </NoticeBody>
    </template>
  </a-drawer>
  <a-modal v-else :open="open" :footer="null" centered :width="480" wrap-class-name="notice-detail-modal" @cancel="store.closeDetail()">
    <template v-if="current">
      <NoticeBody :notice="current.notice">
        <template #actions>
          <NoticeActionButton v-if="hasAction" :notice="current.notice" :slot-key="current.slot" block @done="store.closeDetail()" />
          <a-button :type="hasAction ? 'default' : 'primary'" block @click="store.closeDetail()">知道了</a-button>
        </template>
      </NoticeBody>
    </template>
  </a-modal>
</template>
<style>
.notice-detail-drawer .ant-drawer-content { border-radius: 18px 18px 0 0; max-height: 86dvh; }
.notice-detail-drawer .ant-drawer-body { padding: 20px 18px calc(18px + env(safe-area-inset-bottom)); }
.notice-detail-modal .ant-modal-body { max-height: 70dvh; padding-top: 12px; overflow-y: auto; }
</style>
