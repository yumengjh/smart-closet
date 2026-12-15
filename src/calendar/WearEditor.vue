<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { App } from 'ant-design-vue'
import { CheckOutlined, CloseCircleFilled, SearchOutlined } from '@ant-design/icons-vue'
import { activeCloset } from '../services/activeCloset'
import { closetApi, type Garment } from '../services/api'
import { wearLogApi } from '../services/wearLogs'
import { track } from '../services/analytics'
import { playSound } from '../services/sound'
import { thumbUrl } from '../services/urls'
import { artworkForGarment } from '../domain/outfit-images'
import { formatGarmentLabel, outfitRoleOptions, roleFromGarment, type Outfit } from '../domain/outfit'
import { OCCASIONS } from '../recommend/types'
import { dateLocale } from '../recommend/dateLocale'
import { NOTE_MAX, dateWindow, type WearLog } from './calendar'

/**
 * 补记与修改：从我的搭配选一套，或自己从衣柜里挑（只列已拥有的衣物，种草与回收站里的不能选）。
 * 修改时记录里原有的回收站衣物照旧显示、可以去掉。控件全部用 Ant Design Vue；手机全屏，电脑居中。
 */
const props = defineProps<{ open: boolean; log: WearLog | null; date: string; today: string }>()
const emit = defineEmits<{ close: []; saved: [date: string] }>()
const { message } = App.useApp()

const MAX_GARMENTS = 20
type Entry = { id: string; label: string; url: string | null; off: boolean }
const tab = ref<'outfit' | 'pick'>('outfit')
const closet = ref<Garment[]>([])
const outfits = ref<Outfit[]>([])
const loading = ref(false)
const loadError = ref('')
const selected = ref<string[]>([])
const outfitId = ref<string | null>(null)
const day = ref('')
const occasion = ref<string | undefined>(undefined)
const note = ref('')
const search = ref('')
const role = ref<string>('ALL')
const saving = ref(false)
const skipped = ref(0)
const compact = ref(typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches)
const media = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null
const onMedia = () => { compact.value = !!media?.matches }
media?.addEventListener('change', onMedia)
onBeforeUnmount(() => media?.removeEventListener('change', onMedia))

const editing = computed(() => !!props.log)
const title = computed(() => editing.value ? "改一改" : "补记一天")
const closetById = computed(() => new Map(closet.value.map(g => [g.id, g])))
const known = computed(() => {
  const map = new Map<string, Entry>()
  for (const g of closet.value) map.set(g.id, { id: g.id, label: formatGarmentLabel(g), url: artworkForGarment(g).url, off: false })
  for (const g of props.log?.garments ?? []) if (!map.has(g.id) && g.status !== 'GONE') map.set(g.id, { id: g.id, label: g.name || g.category?.[0] || '衣物', url: g.displayUrl ?? null, off: g.status === 'TRASHED' })
  return map
})
const chosen = computed(() => selected.value.map(id => known.value.get(id)).filter((e): e is Entry => !!e))

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return closet.value.filter(g => (role.value === 'ALL' || roleFromGarment(g) === role.value)
    && (!q || `${formatGarmentLabel(g)} ${g.category.join('')} ${g.primaryColor.join('')}`.toLowerCase().includes(q)))
})
const groups = computed(() => outfitRoleOptions
  .map(option => ({ ...option, items: filtered.value.filter(g => roleFromGarment(g) === option.value) }))
  .filter(group => group.items.length))
const roleFilter = [{ value: 'ALL', label: '全部分类' }, ...outfitRoleOptions]
const occasionOptions = OCCASIONS.map(o => ({ value: o.value, label: o.label }))

async function loadSources() {
  loading.value = true; loadError.value = ''
  try {
    const [garments, saved] = await Promise.all([activeCloset(), closetApi.outfits().catch(() => [] as Outfit[])])
    closet.value = garments; outfits.value = saved
  } catch (cause) { loadError.value = cause instanceof Error ? cause.message : '衣柜没有加载出来。' }
  finally { loading.value = false }
}

watch(() => props.open, open => {
  if (!open) return
  const log = props.log
  selected.value = log ? log.garments.filter(g => g.status !== 'GONE').map(g => g.id) : []
  outfitId.value = log?.outfit?.id ?? null
  day.value = log?.wornOn ?? props.date ?? props.today
  occasion.value = log?.occasion ?? undefined
  note.value = log?.note ?? ''
  search.value = ''; role.value = 'ALL'; skipped.value = 0
  tab.value = log ? 'pick' : 'outfit'
  void loadSources()
}, { immediate: true })

function pickOutfit(outfit: Outfit) {
  const ids: string[] = []
  let missing = 0
  for (const element of outfit.scene.elements) {
    const id = element.garmentId
    if (!id || ids.includes(id)) continue
    if (closetById.value.has(id)) ids.push(id); else missing++
  }
  if (!ids.length) { message.warning('这套里的衣物都不在衣柜里了。'); return }
  selected.value = ids.slice(0, MAX_GARMENTS); skipped.value = missing
  outfitId.value = missing ? null : outfit.id
  playSound('tick')
}
function toggle(id: string) {
  const at = selected.value.indexOf(id)
  if (at >= 0) selected.value = selected.value.filter(x => x !== id)
  else if (selected.value.length >= MAX_GARMENTS) { message.warning('一套最多 20 件。'); return }
  else selected.value = [...selected.value, id]
  outfitId.value = null; skipped.value = 0
}
const outfitThumbs = (outfit: Outfit) => outfit.scene.elements.map(e => closetById.value.get(e.garmentId)).filter((g): g is Garment => !!g).slice(0, 4)

function disabledDate(current: unknown) {
  const text = (current as { format?: (f: string) => string })?.format?.('YYYY-MM-DD')
  if (!text) return false
  const { min, max } = dateWindow(props.today)
  return text < min || text > max
}

async function save() {
  if (!selected.value.length) { message.warning('先选一套搭配，或挑几件衣物。'); return }
  if (!day.value) { message.warning('选一下是哪天穿的。'); return }
  saving.value = true
  try {
    const common = { garmentIds: [...selected.value], wornOn: day.value, note: note.value.trim() || null, occasion: occasion.value || null }
    if (props.log) {
      await wearLogApi.update(props.log.id, { ...common, outfitId: outfitId.value }, props.log.wornOn)
      track('wear_log_edit', { action: 'edit' })
    } else {
      await wearLogApi.create({ ...common, outfitId: outfitId.value, source: outfitId.value ? 'OUTFIT' : 'MANUAL' })
      track('wear_log_backfill', { from: 'calendar' })
    }
    playSound('tick')
    emit('saved', day.value)
  } catch (cause) {
    playSound('error'); message.error(cause instanceof Error ? cause.message : '没有记下来，请再试一次。')
  } finally { saving.value = false }
}
</script>

<template>
  <a-modal :open="open" :title="title" :width="compact ? '100%' : 720" :centered="!compact" wrap-class-name="wear-editor-modal" :class="{ 'wear-editor-full': compact }" ok-text="记下来" cancel-text="先不记" :confirm-loading="saving" destroy-on-close @ok="save" @cancel="emit('close')">
    <div class="we">
      <section class="we-chosen" aria-label="已选衣物">
        <p v-if="!chosen.length" class="we-hint">还没选衣物</p>
        <span v-for="entry in chosen" :key="entry.id" class="we-chip" :class="{ off: entry.off }">
          <img v-if="entry.url" v-image-loading :src="thumbUrl(entry.url, 120)" :alt="entry.label" draggable="false" />
          <a-button type="text" size="small" class="we-chip-x" :aria-label="`去掉${entry.label}`" @click="toggle(entry.id)"><CloseCircleFilled /></a-button>
          <small v-if="entry.off">回收站</small>
        </span>
      </section>
      <p v-if="skipped" class="we-hint">有 {{ skipped }} 件不在衣柜里（种草或已移入回收站），已跳过。</p>

      <a-segmented v-model:value="tab" block :options="[{ value: 'outfit', label: '从我的搭配选' }, { value: 'pick', label: '自己挑' }]" />
      <a-skeleton v-if="loading" active :paragraph="{ rows: 4 }" />
      <a-alert v-else-if="loadError" type="warning" show-icon :message="loadError"><template #action><a-button size="small" @click="loadSources">重新加载</a-button></template></a-alert>
      <template v-else-if="tab === 'outfit'">
        <a-empty v-if="!outfits.length" description="还没有保存的搭配，可以切到“自己挑”" />
        <div v-else class="we-outfits">
          <a-button v-for="outfit in outfits" :key="outfit.id" class="we-outfit" :class="{ on: outfitId === outfit.id }" @click="pickOutfit(outfit)">
            <span class="we-outfit-pics"><img v-for="g in outfitThumbs(outfit)" :key="g.id" v-image-loading :src="thumbUrl(artworkForGarment(g).url, 120)" alt="" draggable="false" loading="lazy" /></span>
            <span class="we-outfit-name">{{ outfit.name }}</span><CheckOutlined v-if="outfitId === outfit.id" />
          </a-button>
        </div>
      </template>
      <template v-else>
        <div class="we-filter">
          <a-input v-model:value="search" allow-clear placeholder="搜索颜色或品类" aria-label="搜索衣物"><template #prefix><SearchOutlined /></template></a-input>
          <a-select v-model:value="role" :options="roleFilter" aria-label="筛选分类" />
        </div>
        <a-empty v-if="!groups.length" description="没有符合条件的衣物" />
        <section v-for="group in groups" :key="group.value" class="we-group">
          <h4>{{ group.label }}</h4>
          <div class="we-garments">
            <a-button v-for="g in group.items" :key="g.id" type="text" class="we-garment" :class="{ on: selected.includes(g.id) }" :aria-pressed="selected.includes(g.id)" :aria-label="formatGarmentLabel(g)" @click="toggle(g.id)">
              <img v-image-loading :src="thumbUrl(artworkForGarment(g).url, 200)" alt="" draggable="false" loading="lazy" decoding="async" />
              <CheckOutlined v-if="selected.includes(g.id)" class="we-check" />
            </a-button>
          </div>
        </section>
      </template>

      <div class="we-form">
        <label>哪天穿的<a-date-picker v-model:value="day" :locale="dateLocale" value-format="YYYY-MM-DD" :disabled-date="disabledDate" :allow-clear="false" /></label>
        <label>场合（可不选）<a-select v-model:value="occasion" allow-clear placeholder="不选" :options="occasionOptions" /></label>
        <label class="we-wide">一句话（可不写）<a-textarea v-model:value="note" :maxlength="NOTE_MAX" show-count :auto-size="{ minRows: 2, maxRows: 4 }" placeholder="例如：面试，有点冷" /></label>
        <p class="we-hint">场合和备注只有你自己看得到，不影响推荐。</p>
      </div>
    </div>
  </a-modal>
</template>

<style>
.wear-editor-modal .we { display: flex; flex-direction: column; gap: 12px; }
.wear-editor-modal .we-hint { margin: 0; font-size: 12px; color: var(--muted); }
.wear-editor-modal .we-chosen { display: flex; flex-wrap: wrap; gap: 8px; min-height: 28px; }
.wear-editor-modal .we-chip { position: relative; width: 52px; height: 64px; border-radius: 8px; background: var(--surface-alt); }
.wear-editor-modal .we-chip img { width: 100%; height: 100%; object-fit: contain; }
.wear-editor-modal .we-chip.off img { filter: grayscale(1); opacity: 0.55; }
.wear-editor-modal .we-chip small { position: absolute; inset: auto 0 0; font-size: 10px; text-align: center; color: var(--muted); }
.wear-editor-modal .we-chip-x { position: absolute; top: -8px; right: -8px; width: 24px; min-width: 24px; height: 24px; padding: 0; color: var(--muted-strong); }
.wear-editor-modal .we-outfits { display: flex; flex-direction: column; gap: 8px; max-height: 40vh; overflow-y: auto; }
.wear-editor-modal .we-outfit { display: flex; align-items: center; gap: 10px; height: auto; min-height: 56px; padding: 6px 10px; text-align: left; }
.wear-editor-modal .we-outfit.on { border-color: var(--ink); }
.wear-editor-modal .we-outfit-pics { display: flex; gap: 2px; }
.wear-editor-modal .we-outfit-pics img { width: 36px; height: 44px; object-fit: contain; }
.wear-editor-modal .we-outfit-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.wear-editor-modal .we-filter { display: grid; grid-template-columns: minmax(0, 1fr) 120px; gap: 8px; }
.wear-editor-modal .we-group h4 { margin: 4px 0 6px; font-size: 13px; font-weight: 500; color: var(--muted); }
.wear-editor-modal .we-garments { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 8px; }
.wear-editor-modal .we-garment { position: relative; height: auto; aspect-ratio: 3 / 4; padding: 4px; border-radius: 10px; background: var(--surface-alt); }
.wear-editor-modal .we-garment img { width: 100%; height: 100%; object-fit: contain; }
.wear-editor-modal .we-garment.on { box-shadow: 0 0 0 2px var(--ink); }
.wear-editor-modal .we-check { position: absolute; top: 4px; right: 4px; padding: 3px; border-radius: 50%; font-size: 11px; color: var(--surface); background: var(--ink); }
.wear-editor-modal .we-form { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; }
.wear-editor-modal .we-form label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted-strong); }
.wear-editor-modal .we-wide, .wear-editor-modal .we-form .we-hint { grid-column: 1 / -1; }
@media (max-width: 767px) {
  .wear-editor-modal .ant-modal { top: 0; max-width: 100vw; margin: 0; padding: 0; }
  .wear-editor-modal .ant-modal-content { display: flex; flex-direction: column; min-height: 100dvh; border-radius: 0; }
  .wear-editor-modal .ant-modal-body { flex: 1; overflow-y: auto; }
  .wear-editor-modal .we-form { grid-template-columns: 1fr; }
}
</style>
