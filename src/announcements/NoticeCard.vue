<script setup lang="ts">
import './notice.css'
import NoticeGlyph from './NoticeGlyph.vue'
import NoticeTag from './NoticeTag.vue'
import { vNoticeImpression } from './impression'
import { noticeSummary, type Notice, type NoticeSlot } from './slots'

/** 横幅里的一张卡片（76px）：56px 方图（没有图时是按级别着色的图标方块）+ 标题与摘要；点卡片看详情，可关闭的右侧是 ×，否则是 › 。 */
defineProps<{ notice: Notice; slotKey: NoticeSlot }>()
defineEmits<{ open: []; dismiss: [] }>()
</script>
<template>
  <div v-notice-impression="{ notice, slot: slotKey }" class="nc" :data-notice-level="notice.level">
    <button type="button" class="nc-main" @click="$emit('open')">
      <img v-if="notice.thumbUrl" class="nc-thumb" :src="notice.thumbUrl" alt="" loading="lazy" />
      <span v-else class="nc-thumb nc-ph"><NoticeGlyph :level="notice.level" :size="24" /></span>
      <span class="nc-copy">
        <span class="nc-title"><NoticeTag :level="notice.level" /><b>{{ notice.title }}</b></span>
        <small>{{ noticeSummary(notice) }}</small>
      </span>
      <svg v-if="!notice.closable" class="nc-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </button>
    <button v-if="notice.closable" type="button" class="nc-close" aria-label="关闭这条公告" @click="$emit('dismiss')"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
  </div>
</template>
<style scoped>
.nc { display: flex; align-items: center; box-sizing: border-box; height: 76px; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); overflow: hidden; }
.nc-main { display: flex; flex: 1; align-items: center; gap: 12px; min-width: 0; height: 100%; padding: 0 12px 0 10px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.nc-main:focus-visible, .nc-close:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; border-radius: 16px; }
.nc-thumb { flex: none; width: 56px; height: 56px; border-radius: 12px; background: var(--surface-alt); object-fit: cover; }
.nc-ph { display: flex; align-items: center; justify-content: center; background: var(--nt-bg); color: var(--nt-fg); }
.nc-copy { display: flex; flex: 1; flex-direction: column; gap: 4px; min-width: 0; }
.nc-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.nc-title b { min-width: 0; overflow: hidden; font-size: 15px; font-weight: 600; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
.nc-copy small { overflow: hidden; color: var(--muted); font-size: 13px; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
.nc-copy small:empty { display: none; }
.nc-arrow { flex: none; color: var(--muted-subtle); }
.nc-close { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-right: 2px; padding: 0; border: 0; background: none; color: var(--muted); cursor: pointer; }
</style>
