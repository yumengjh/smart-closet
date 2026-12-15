<script setup lang="ts">
import { computed } from 'vue'
import { coverTint } from '../today/deck'
import { thumbUrl } from '../services/urls'
import { isFuture, monthGrid, type WearLog } from './calendar'

/** 月视图网格：周一开头；有记录的日子显示当天第一套的色调底和一到两件衣物小图，多套时右上角角标。 */
const props = defineProps<{ month: string; byDay: Map<string, WearLog[]>; today: string; highlight?: string }>()
const emit = defineEmits<{ select: [date: string] }>()
const weeks = computed(() => monthGrid(props.month))
const heads = ['一', '二', '三', '四', '五', '六', '日']

function cover(date: string) {
  const first = props.byDay.get(date)?.[0]
  if (!first) return null
  const pieces = first.garments.filter(g => g.status !== 'GONE').map(g => ({ id: g.id, role: g.role || 'OTHER', color: g.color || '', displayUrl: g.displayUrl }))
  const shown = pieces.filter(p => p.displayUrl).slice(0, 2)
  return { tint: coverTint(pieces), shown }
}
const marked = (date: string) => !!props.highlight && !!props.byDay.get(date)?.some(log => log.garments.some(g => g.id === props.highlight))
const label = (date: string) => {
  const n = props.byDay.get(date)?.length ?? 0
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日${n ? `，记了 ${n} 套` : ''}`
}
</script>

<template>
  <div class="cal-grid" role="grid" :aria-label="`${month} 穿搭日历`">
    <div class="cal-head" role="row"><span v-for="h in heads" :key="h" role="columnheader">{{ h }}</span></div>
    <div v-for="(week, i) in weeks" :key="i" class="cal-week" role="row">
      <template v-for="cell in week" :key="cell.date">
        <span v-if="!cell.inMonth" class="cal-empty" role="gridcell" />
        <a-button v-else type="text" class="cal-cell" role="gridcell" :class="{ today: cell.date === today, has: byDay.has(cell.date), hit: marked(cell.date), dim: !!highlight && byDay.has(cell.date) && !marked(cell.date) }"
          :disabled="isFuture(cell.date, today)" :aria-label="label(cell.date)" :style="cover(cell.date) ? { '--tint': cover(cell.date)!.tint } : undefined" @click="emit('select', cell.date)">
          <span class="cal-day">{{ Number(cell.date.slice(8, 10)) }}</span>
          <span v-if="cover(cell.date)" class="cal-pics"><img v-for="p in cover(cell.date)!.shown" :key="p.id" v-image-loading :src="thumbUrl(p.displayUrl, 120)" alt="" draggable="false" loading="lazy" decoding="async" /></span>
          <span v-if="(byDay.get(cell.date)?.length ?? 0) > 1" class="cal-count">{{ byDay.get(cell.date)!.length }}</span>
        </a-button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.cal-grid { display: flex; flex-direction: column; gap: 6px; }
.cal-head, .cal-week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.cal-head span { text-align: center; font-size: 12px; color: var(--muted); }
.cal-empty { min-height: 44px; }
.cal-cell { position: relative; display: flex; flex-direction: column; align-items: stretch; justify-content: flex-start; gap: 2px; min-width: 44px; min-height: 64px; height: auto; padding: 4px; overflow: hidden; border-radius: 10px; background: var(--surface-alt); }
.cal-cell.has { background: color-mix(in srgb, var(--tint, #dccbaa) 22%, var(--surface)); }
.cal-cell.today { box-shadow: 0 0 0 2px var(--ink); }
.cal-cell.hit { box-shadow: 0 0 0 2px var(--accent); }
.cal-cell.dim { opacity: 0.45; }
.cal-cell[disabled] { opacity: 0.35; background: transparent; }
.cal-day { align-self: flex-start; font-size: 12px; line-height: 1; color: var(--muted-strong); font-variant-numeric: tabular-nums; }
.cal-pics { display: flex; flex: 1; align-items: center; justify-content: center; gap: 1px; min-height: 0; }
.cal-pics img { min-width: 0; flex: 1 1 0; max-width: 50%; max-height: 38px; object-fit: contain; }
.cal-count { position: absolute; top: 3px; right: 3px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; font-size: 11px; line-height: 16px; text-align: center; color: var(--surface); background: var(--ink); }
@media (max-width: 480px) { .cal-grid { gap: 4px; } .cal-head, .cal-week { gap: 4px; } .cal-cell { min-height: 58px; padding: 3px; } }
</style>
