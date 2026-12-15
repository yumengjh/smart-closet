<script setup lang="ts">
import { computed } from 'vue'
import { thumbUrl } from '../services/urls'
import { OCCASIONS } from '../recommend/types'
import { MAX_PER_DAY, canBackfill, sourceLabel, type WearLog } from './calendar'

/** 某一天的底部抽屉：当天每套的衣物、场合、备注与来源，可改、可删，不满 5 套时可以再记一套。 */
const props = defineProps<{ open: boolean; date: string; logs: WearLog[]; today: string }>()
const emit = defineEmits<{ close: []; edit: [log: WearLog]; remove: [log: WearLog]; add: [] }>()
const title = computed(() => props.date ? `${Number(props.date.slice(5, 7))}月${Number(props.date.slice(8, 10))}日${props.date === props.today ? ' · 今天' : ''}` : '')
const occasionLabel = (value: string | null) => OCCASIONS.find(o => o.value === value)?.label ?? ''
const canAdd = computed(() => props.logs.length < MAX_PER_DAY && canBackfill(props.date, props.today))
const garmentName = (g: { name?: string | null; category?: string[] }) => g.name || g.category?.[0] || '衣物'
</script>

<template>
  <a-drawer :open="open" placement="bottom" height="auto" :title="title" :body-style="{ maxHeight: '70vh', paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }" @close="emit('close')">
    <a-empty v-if="!logs.length" description="这天还没有记录" />
    <ol v-else class="day-list">
      <li v-for="(log, i) in logs" :key="log.id" class="day-item">
        <div class="day-meta"><b>第 {{ i + 1 }} 套</b><span>{{ sourceLabel(log) }}</span><a-tag v-if="occasionLabel(log.occasion)" :bordered="false">{{ occasionLabel(log.occasion) }}</a-tag></div>
        <div class="day-pics">
          <span v-for="g in log.garments" :key="g.id" class="day-pic" :class="{ off: g.status === 'TRASHED' || g.status === 'GONE' }">
            <img v-if="g.status !== 'GONE' && g.displayUrl" v-image-loading :src="thumbUrl(g.displayUrl, 160)" :alt="garmentName(g)" draggable="false" loading="lazy" decoding="async" />
            <span v-else class="day-gone">这件已经删除</span>
            <small v-if="g.status === 'TRASHED'">已移入回收站</small>
          </span>
        </div>
        <p v-if="log.note" class="day-note">{{ log.note }}</p>
        <div class="day-actions">
          <a-button size="small" @click="emit('edit', log)">改一改</a-button>
          <a-popconfirm title="删掉这套记录？" ok-text="删掉" cancel-text="先留着" placement="topRight" @confirm="emit('remove', log)"><a-button size="small" danger>删掉</a-button></a-popconfirm>
        </div>
      </li>
    </ol>
    <div class="day-foot"><a-button v-if="canAdd" type="primary" size="large" block @click="emit('add')">再记一套</a-button><small v-else-if="logs.length >= MAX_PER_DAY">这天已经记了 5 套</small></div>
  </a-drawer>
</template>

<style scoped>
.day-list { display: flex; flex-direction: column; gap: 16px; margin: 0; padding: 0; list-style: none; }
.day-item { display: flex; flex-direction: column; gap: 8px; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
.day-item:last-child { border-bottom: 0; }
.day-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); }
.day-meta b { color: var(--ink); font-weight: 600; }
.day-pics { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; }
.day-pic { position: relative; display: flex; flex: none; flex-direction: column; align-items: center; justify-content: center; width: 72px; height: 88px; border-radius: 10px; background: var(--surface-alt); overflow: hidden; }
.day-pic img { width: 100%; height: 100%; object-fit: contain; }
.day-pic.off img { filter: grayscale(1); opacity: 0.55; }
.day-pic small { position: absolute; inset: auto 0 0; padding: 1px 2px; font-size: 10px; text-align: center; color: var(--surface); background: color-mix(in srgb, var(--ink) 70%, transparent); }
.day-gone { padding: 4px; font-size: 11px; text-align: center; color: var(--muted); }
.day-note { margin: 0; font-size: 14px; color: var(--muted-strong); white-space: pre-wrap; word-break: break-word; }
.day-actions { display: flex; gap: 8px; justify-content: flex-end; }
.day-foot { display: flex; justify-content: center; margin-top: 12px; color: var(--muted); }
</style>
