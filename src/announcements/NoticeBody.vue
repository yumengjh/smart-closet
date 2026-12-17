<script setup lang="ts">
import { computed } from 'vue'
import NoticeTag from './NoticeTag.vue'
import { noticeDayText, parseBody, type Notice } from './slots'

/** 公告全文：配图、标签与日期、标题、正文（纯文本：空行分段、“- ”开头为列表，不用 v-html）。按钮由外面放进 actions 插槽。 */
const props = defineProps<{ notice: Notice; titleId?: string; /** 只要正文，不画配图与标题（登录页卡片自己有标题）。 */ bare?: boolean }>()
const blocks = computed(() => parseBody(props.notice.body))
const day = computed(() => noticeDayText(props.notice.startsAtMs, Date.now()))
</script>
<template>
  <article class="nb">
    <img v-if="notice.imageUrl && !bare" class="nb-image" :src="notice.imageUrl" alt="" loading="lazy" />
    <header v-if="!bare" class="nb-head"><NoticeTag :level="notice.level" /><span v-if="day" class="nb-day">{{ day }}</span></header>
    <h2 v-if="!bare" :id="titleId" class="nb-title">{{ notice.title }}</h2>
    <p v-if="notice.summary && !blocks.length" class="nb-text">{{ notice.summary }}</p>
    <div v-if="blocks.length" class="nb-body">
      <template v-for="(block, i) in blocks" :key="i">
        <p v-if="block.type === 'p'" class="nb-text">{{ block.text }}</p>
        <ul v-else class="nb-list"><li v-for="(item, j) in block.items" :key="j">{{ item }}</li></ul>
      </template>
    </div>
    <div v-if="$slots.actions" class="nb-actions"><slot name="actions" /></div>
  </article>
</template>
<style scoped>
.nb-image { display: block; width: 100%; max-height: 260px; margin-bottom: 14px; border-radius: 16px; background: var(--surface-alt); object-fit: contain; }
.nb-head { display: flex; align-items: center; gap: 8px; min-height: 18px; }
.nb-day { color: var(--muted); font-size: 12px; }
.nb-title { margin: 8px 0 12px; font-size: 20px; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; }
.nb-text { margin: 0 0 12px; color: var(--ink); font-size: var(--nb-text, 15px); line-height: var(--nb-leading, 1.8); white-space: pre-line; overflow-wrap: anywhere; }
.nb-body > :last-child, .nb-text:last-child { margin-bottom: 0; }
.nb-list { margin: 0 0 12px; padding: 0; list-style: none; color: var(--ink); font-size: var(--nb-text, 15px); line-height: var(--nb-leading, 1.8); }
.nb-list li { position: relative; padding-left: 16px; overflow-wrap: anywhere; }
.nb-list li::before { content: ''; position: absolute; top: .75em; left: 2px; width: 6px; height: 6px; margin-top: -3px; border-radius: 50%; background: var(--muted-subtle); }
.nb-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 18px; }
</style>
