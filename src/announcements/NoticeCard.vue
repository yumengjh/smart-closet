<script setup lang="ts">
import { CloseOutlined } from '@ant-design/icons-vue'
import NoticeTag from './NoticeTag.vue'
import { vNoticeImpression } from './impression'
import { noticeSummary, type Notice, type NoticeSlot } from './slots'

/** 横幅里的一张矮卡片（≤64px）：缩略图 + 标题 + 摘要；点卡片看详情，× 关闭（点击区 44px）。 */
defineProps<{ notice: Notice; slotKey: NoticeSlot }>()
defineEmits<{ open: []; dismiss: [] }>()
</script>
<template>
  <div v-notice-impression="{ notice, slot: slotKey }" class="nc">
    <a-button type="text" class="nc-main" @click="$emit('open')">
      <img v-if="notice.thumbUrl" class="nc-thumb" :src="notice.thumbUrl" alt="" loading="lazy" />
      <span class="nc-copy">
        <span class="nc-title"><NoticeTag :level="notice.level" /><b>{{ notice.title }}</b></span>
        <small v-if="noticeSummary(notice)">{{ noticeSummary(notice) }}</small>
      </span>
    </a-button>
    <a-button v-if="notice.closable" type="text" class="nc-close" aria-label="关闭这条公告" @click="$emit('dismiss')"><CloseOutlined /></a-button>
  </div>
</template>
<style scoped>
.nc { display: flex; align-items: center; min-height: 56px; max-height: 64px; border-radius: var(--radius-lg); background: var(--surface); box-shadow: 0 0 0 1px var(--line); overflow: hidden; }
.nc-main.ant-btn { display: flex; flex: 1; align-items: center; gap: 10px; min-width: 0; height: 56px; padding: 0 4px 0 10px; text-align: left; }
.nc-thumb { flex: none; width: 40px; height: 40px; border-radius: var(--radius-sm); background: var(--surface-alt); object-fit: cover; }
.nc-copy { display: flex; flex: 1; flex-direction: column; min-width: 0; line-height: 1.35; }
.nc-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.nc-title b { min-width: 0; overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.nc-copy small { overflow: hidden; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.nc-close.ant-btn { flex: none; width: 44px; min-width: 44px; height: 44px; padding: 0; color: var(--muted); }
</style>
