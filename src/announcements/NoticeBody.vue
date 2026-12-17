<script setup lang="ts">
import { computed } from 'vue'
import NoticeTag from './NoticeTag.vue'
import { parseBody, type Notice } from './slots'

/** 公告全文：配图、级别标签、标题、正文（纯文本：空行分段、“- ”开头为列表，不用 v-html）。按钮由外面放进 actions 插槽。 */
const props = defineProps<{ notice: Notice; /** 只要正文，不画配图与标题（登录页卡片自己有标题）。 */ bare?: boolean }>()
const blocks = computed(() => parseBody(props.notice.body))
const day = computed(() => props.notice.startsAtMs ? new Date(props.notice.startsAtMs).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' }) : '')
</script>
<template>
  <article class="nb">
    <img v-if="notice.imageUrl && !bare" class="nb-image" :src="notice.imageUrl" alt="" loading="lazy" />
    <header v-if="!bare" class="nb-head"><NoticeTag :level="notice.level" /><span v-if="day" class="nb-day">{{ day }}</span></header>
    <h2 v-if="!bare" class="nb-title">{{ notice.title }}</h2>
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
.nb-image { display: block; width: 100%; max-height: 260px; margin-bottom: 14px; border-radius: var(--radius-md); background: var(--surface-alt); object-fit: contain; }
.nb-head { display: flex; align-items: center; gap: 8px; min-height: 22px; }
.nb-day { color: var(--muted); font-size: 12px; }
.nb-title { margin: 6px 0 10px; font-size: 18px; font-weight: 650; line-height: 1.4; overflow-wrap: anywhere; }
.nb-text { margin: 0 0 10px; color: var(--ink); font-size: 14px; line-height: 1.75; white-space: pre-line; overflow-wrap: anywhere; }
.nb-list { margin: 0 0 10px; padding-left: 20px; color: var(--ink); font-size: 14px; line-height: 1.75; }
.nb-list li { overflow-wrap: anywhere; }
.nb-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
</style>
