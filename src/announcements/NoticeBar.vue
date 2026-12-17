<script setup lang="ts">
import { computed } from 'vue'
import { CloseOutlined, RightOutlined } from '@ant-design/icons-vue'
import NoticeTag from './NoticeTag.vue'
import { vNoticeImpression } from './impression'
import { useAnnouncementStore } from './store'

/** 全站顶部条（主界面顶栏下方）：一行，级别小标签 + 标题，点开详情；右侧 ×（不可关闭的公告没有 ×，到期自动消失）。 */
const store = useAnnouncementStore()
const notice = computed(() => store.visibleFor('TOP_BAR')[0] ?? null)
</script>
<template>
  <div v-if="notice" v-notice-impression="{ notice, slot: 'TOP_BAR' }" class="notice-bar" :class="{ important: notice.level === 'IMPORTANT' }" role="region" aria-label="公告">
    <a-button type="text" class="nb-main" @click="store.openDetail(notice, 'TOP_BAR')"><NoticeTag :level="notice.level" /><span class="nb-title">{{ notice.title }}</span><RightOutlined class="nb-arrow" /></a-button>
    <a-button v-if="notice.closable" type="text" class="nb-close" aria-label="关闭这条公告" @click="store.dismiss(notice, 'TOP_BAR')"><CloseOutlined /></a-button>
  </div>
</template>
<style scoped>
.notice-bar { display: flex; align-items: center; margin: 0 16px; border-radius: var(--radius-md); background: var(--info-bg); color: var(--ink); }
.notice-bar.important { background: var(--warning-bg); }
.nb-main.ant-btn { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; height: 40px; padding: 0 6px 0 12px; text-align: left; }
.nb-title { flex: 1; min-width: 0; overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.nb-arrow { flex: none; color: var(--muted-subtle); font-size: 10px; }
.nb-close.ant-btn { flex: none; width: 44px; min-width: 44px; height: 44px; padding: 0; color: var(--muted); }
@media (min-width: 1024px) { .notice-bar { margin: 0 36px; } }
</style>
