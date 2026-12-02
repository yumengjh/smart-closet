<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRightOutlined, ClockCircleOutlined, CheckCircleFilled, ExclamationCircleOutlined, ThunderboltOutlined, VideoCameraOutlined } from '@ant-design/icons-vue'
import { taskLabels, isProcessing } from '../domain/workflow'
import type { Garment } from '../services/api'
import GarmentArt from './GarmentArt.vue'
import { playSound } from '../services/sound'
import { tryOnAccess } from '../tryon/access'
import { wantedLabel } from '../wardrobe/wanted'
import { holdLabel, holdOf } from '../wardrobe/holds'

/** review (issue #88): why the category needs checking, shown as a small warning badge. */
const props = defineProps<{ garment: Garment; pending?: boolean; trashed?: boolean; selectable?: boolean; selected?: boolean; review?: string }>()
const emit = defineEmits<{ toggle: [] }>()
const router = useRouter()
const stickerPending = computed(() => Boolean(props.garment.imageProcessing?.stickerRequired && !props.garment.imageProcessing.stickerReady && !isProcessing(props.garment.taskStatus)))
const title = computed(() => props.garment.name || (props.garment.category[0] && props.garment.category[0] !== '未分类'
  ? `${props.garment.primaryColor[0] === '未知颜色' ? '' : props.garment.primaryColor[0] || ''}${props.garment.category[0]}`
  : '未分类衣物'))
const aiGenerated = computed(() => Boolean(props.garment.images.find(image => image.id === props.garment.displayAssetId)?.aiGenerated))
// Issue #1: a picture still waiting in the queue looks like a finished (possibly broken) result; say so on the card.
const queueLabel = computed(() => props.garment.taskStatus === 'QUEUED' ? '排队中' : props.garment.taskStatus === 'RUNNING' ? '正在整理' : props.garment.taskStatus === 'CANCEL_REQUESTED' ? '正在取消' : '')
const pendingLabel = computed(() => `${stickerPending.value ? '透明图待继续' : props.garment.taskStatus ? taskLabels[props.garment.taskStatus] : '等你确认'} · 整理中`)
function openGarment() { if (props.selectable) { emit('toggle'); return }
  if (!props.pending && !props.trashed) playSound('tap'); void router.push(`/garment/${props.garment.id}`) }
</script>

<template>
  <article class="garment-card" :class="{ selected }" tabindex="0" :role="selectable ? 'checkbox' : 'link'" :aria-checked="selectable ? selected : undefined" :aria-label="selectable ? `选择${title}` : `打开${title}`" @keydown.enter="openGarment()" @click="openGarment()">
    <div class="card-image-wrap">
      <GarmentArt :garment="garment" />
      <a-tooltip v-if="tryOnAccess?.enabled && !pending && !trashed && !selectable && (garment.status === 'ACTIVE' || garment.status === 'WANTED')" title="镜头试穿" :trigger="['hover', 'focus']">
        <a-button class="card-tryon" shape="circle" :aria-label="`镜头试穿${title}`" @click.stop="router.push({ path: '/try-on', query: { garment: garment.id } })" @keydown.enter.stop><VideoCameraOutlined /></a-button>
      </a-tooltip>
      <a-tag v-if="queueLabel && !trashed" class="card-queue" :color="garment.taskStatus === 'QUEUED' ? 'default' : 'processing'" :aria-label="`图片${queueLabel}，展示图可能还不是最终结果`" :title="`图片${queueLabel}，展示图可能还不是最终结果`">{{ queueLabel }}</a-tag>
      <a-checkbox v-if="selectable" class="card-check" :checked="selected" tabindex="-1" @click.stop @change="emit('toggle')" />
      <button v-if="!pending && !trashed && !selectable" class="card-more" aria-label="打开衣物详情" @click.stop="openGarment()"><ArrowRightOutlined /></button>
    </div>
    <div class="card-copy">
      <div>
        <div class="card-title-row">
          <h3>{{ title }}</h3>
          <span class="card-badges">
            <a-tag v-if="holdOf(garment.id)" class="card-hold" :bordered="false" :title="`${holdLabel(holdOf(garment.id))}：暂时不推荐，回来后自动恢复`">{{ holdLabel(holdOf(garment.id)) }}</a-tag>
            <a-tag v-if="garment.status === 'WANTED'" class="card-wanted" :title="`${wantedLabel}：还没买，不参与推荐与统计`">{{ wantedLabel }}</a-tag>
            <a-tag v-if="garment.sourceOrigin === 'PRESET'" class="card-preset" title="预设衣物的示意图，可在详情里换成自己的照片">预设</a-tag>
            <a-tooltip v-if="pending" :title="pendingLabel" :trigger="['hover', 'focus']">
              <span class="card-badge pending" tabindex="0" role="img" :aria-label="pendingLabel"><ClockCircleOutlined /></span>
            </a-tooltip>
            <a-tooltip v-else-if="!trashed && stickerPending" title="已收进衣柜 · 透明图未完成" :trigger="['hover', 'focus']">
              <span class="card-badge done" tabindex="0" role="img" aria-label="已收进衣柜 · 透明图未完成"><CheckCircleFilled /></span>
            </a-tooltip>
            <a-tooltip v-if="review" :title="`需核对：${review}`" :trigger="['hover', 'focus']">
              <span class="card-badge review" tabindex="0" role="img" :aria-label="`需核对：${review}`"><ExclamationCircleOutlined /></span>
            </a-tooltip>
            <a-tooltip v-if="aiGenerated" title="AI 生成 · 可能含推测细节" :trigger="['hover', 'focus']">
              <span class="card-badge ai" tabindex="0" role="img" aria-label="AI 生成 · 可能含推测细节"><ThunderboltOutlined /></span>
            </a-tooltip>
          </span>
        </div>
        <p>{{ garment.patterns[0] || '资料还没填' }}<span v-if="garment.seasons.length"> · {{ garment.seasons.slice(0, 2).join(' / ') }}</span></p>
      </div>
      <span class="card-swatch" :style="{ background: garment.imageColor }" :aria-label="garment.primaryColor[0] || '未知颜色'"></span>
    </div>
  </article>
</template>

<style scoped>
.card-title-row{display:flex;align-items:center;gap:6px;min-width:0}
.card-title-row h3{flex:1;min-width:0}
.card-badges{display:flex;align-items:center;gap:4px;flex-shrink:0}
.card-badge{display:grid;place-items:center;width:18px;height:18px;border-radius:50%;color:var(--muted-strong);font-size:12px;cursor:default}
.card-badge.pending{color:var(--warning)}
.card-badge.done{color:var(--success)}
.card-badge.review{color:var(--warning)}
.card-check{position:absolute;left:10px;top:10px;z-index:1}
.card-queue{position:absolute;right:8px;bottom:8px;z-index:1;margin:0;font-size:11px;line-height:18px;padding:0 6px;pointer-events:none}
.garment-card.selected .card-image-wrap{box-shadow:0 0 0 2px var(--accent)}
.card-wanted{margin:0;border:0;color:var(--accent-strong);background:var(--accent-soft);font-size:11px;line-height:18px;padding:0 6px}
.card-hold{margin:0;border:0;color:var(--muted-strong);background:var(--surface-alt);font-size:11px;line-height:18px;padding:0 6px}
.garment-card:has(.card-wanted) .card-image-wrap{outline:1.5px dashed var(--accent);outline-offset:-6px}
/* Small camera icon in the top-left corner: shown on hover/focus with a mouse, always visible (but small) on touch screens. */
.card-tryon.ant-btn{position:absolute;left:10px;top:10px;z-index:1;width:32px;min-width:32px;height:32px;padding:0;border:0;background:var(--overlay);color:var(--muted-strong);box-shadow:none;opacity:0;transition:opacity .2s}
.card-tryon.ant-btn:hover{color:var(--ink);background:var(--overlay)}
.garment-card:hover .card-tryon.ant-btn,.card-tryon.ant-btn:focus-visible{opacity:1}
@media (hover:none){.card-tryon.ant-btn{opacity:1;left:8px;top:8px;width:28px;min-width:28px;height:28px;font-size:13px}}
@media (prefers-reduced-motion:reduce){.card-tryon.ant-btn{transition:none}}
</style>
