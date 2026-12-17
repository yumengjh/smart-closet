<script setup lang="ts">
// 游客版“衣柜”：只读的示例衣柜，“衣服”“搭配”两栏，衣架与平铺两种看法（本机记住），可切换女生、男生。
// 搜索框点了弹出注册面板；点衣物看只读详情。不调用任何正式接口。
import { computed, onMounted, ref } from 'vue'
import { App as AntApp } from 'ant-design-vue'
import { SearchOutlined, StarOutlined } from '@ant-design/icons-vue'
import PageTitle from '../shell/PageTitle.vue'
import OutfitCollage from '../today/OutfitCollage.vue'
import { mediaUrl } from '../services/urls'
import { addWant, MAX_WANTS } from './local'
import { guestBays, pieceOf } from './logic'
import { VARIANT_LABEL, type GuestVariant, type SnapshotGarment } from './types'
import { useGuestStore } from './store'

const guest = useGuestStore(); const { message } = AntApp.useApp()
const tab = ref<'garments' | 'outfits'>('garments')
const garments = computed(() => guest.showcase?.garments ?? [])
const bays = computed(() => guestBays(garments.value))
const outfits = computed(() => {
  const byId = new Map(garments.value.map(g => [g.id, g]))
  return (guest.showcase?.outfits ?? []).map(o => ({ ...o, pieces: o.garmentIds.map(id => byId.get(id)).filter((g): g is SnapshotGarment => Boolean(g)).map(pieceOf) })).filter(o => o.pieces.length)
})
const view = computed(() => guest.prefs.rackView)
const opened = ref<SnapshotGarment | null>(null)
onMounted(() => { void guest.ensureSnapshot() })
function wantOutfit(id: string) {
  const result = addWant(guest.data, { kind: 'SHOWCASE', outfitId: id })
  if (result.status === 'full') message.info(`这台设备上最多存 ${MAX_WANTS} 套，注册后不限`)
  else { guest.save(result.data); guest.firstSaveTip(text => message.info(text)) }
  guest.openAuth('WANT', 'card')
}
const detailRows = (g: SnapshotGarment) => [['品类', g.category], ['颜色', g.color], ['风格', g.styles.join('、')], ['季节', g.seasons.join('、')]].filter(([, v]) => v)
</script>
<template>
  <PageTitle title="衣柜" :count="garments.length || null" unit="件" />
  <div class="gw">
    <div class="gw-bar">
      <a-segmented :value="tab" :options="[{ value: 'garments', label: '衣服' }, { value: 'outfits', label: '搭配' }]" @change="(v: unknown) => tab = v as 'garments' | 'outfits'" />
      <a-segmented v-if="guest.variants.length > 1" :value="guest.variant" :options="guest.variants.map(v => ({ value: v, label: VARIANT_LABEL[v] }))" @change="(v: unknown) => guest.setVariant(v as GuestVariant)" />
    </div>
    <a-input class="gw-search" placeholder="在衣柜里找" readonly aria-label="搜索衣柜" @focus="guest.openAuth('SEARCH', 'card')" @click="guest.openAuth('SEARCH', 'card')"><template #prefix><SearchOutlined /></template></a-input>
    <a-skeleton v-if="guest.snapshotLoading && !guest.showcase" active :paragraph="{ rows: 8 }" />
    <a-empty v-else-if="!garments.length" :description="guest.snapshotError || '示例衣柜里暂时没有衣服。'" />
    <template v-else-if="tab === 'garments'">
      <a-segmented class="gw-view" :value="view" :options="[{ value: 'hanger', label: '衣架' }, { value: 'flat', label: '平铺' }]" @change="(v: unknown) => guest.setPrefs({ rackView: v as 'hanger' | 'flat' })" />
      <section v-if="view === 'hanger'" class="gw-bays">
        <div v-for="bay in bays" :key="bay.label" class="gw-bay">
          <h3>{{ bay.label }} <small>{{ bay.items.length }}</small></h3>
          <div class="gw-row"><button v-for="g in bay.items" :key="g.id" type="button" class="gw-hang" :aria-label="g.name" @click="opened = g"><img v-image-loading :src="mediaUrl(g.thumbUrl)" :alt="g.name" loading="lazy" decoding="async" /><span>{{ g.name }}</span></button></div>
        </div>
      </section>
      <section v-else class="gw-grid">
        <button v-for="g in garments" :key="g.id" type="button" class="gw-card" :aria-label="g.name" @click="opened = g"><img v-image-loading :src="mediaUrl(g.thumbUrl)" :alt="g.name" loading="lazy" decoding="async" /><span>{{ g.name }}</span></button>
      </section>
    </template>
    <section v-else class="gw-outfits">
      <a-empty v-if="!outfits.length" description="示例衣柜里还没有搭配。" />
      <article v-for="o in outfits" :key="o.id" class="gw-outfit">
        <div class="gw-outfit-art"><OutfitCollage :pieces="o.pieces" :title="o.name" /></div>
        <footer><b>{{ o.name }}</b><a-button shape="circle" aria-label="收进想穿" @click="wantOutfit(o.id)"><StarOutlined /></a-button></footer>
      </article>
    </section>
    <a-drawer :open="Boolean(opened)" placement="bottom" :height="460" :title="opened?.name" @close="opened = null">
      <div v-if="opened" class="gw-detail">
        <img :src="mediaUrl(opened.imageUrl)" :alt="opened.name" />
        <dl><template v-for="[label, value] in detailRows(opened)" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></template></dl>
      </div>
    </a-drawer>
  </div>
</template>
<style scoped>
.gw { display: flex; flex-direction: column; gap: 12px; }
.gw-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.gw-search { max-width: 420px; cursor: pointer; }
.gw-view { align-self: flex-start; }
.gw-bay h3 { margin: 8px 0; font-size: 14px; font-weight: 600; }
.gw-bay h3 small { margin-left: 4px; color: var(--muted); font-weight: 400; }
.gw-row { display: flex; gap: 8px; padding-bottom: 6px; overflow-x: auto; scrollbar-width: none; }
.gw-row::-webkit-scrollbar { display: none; }
.gw-hang, .gw-card { display: flex; flex: none; flex-direction: column; gap: 4px; width: 112px; padding: 0; border: 0; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.gw-hang img, .gw-card img { width: 100%; aspect-ratio: 3 / 4; padding: 8px; object-fit: contain; border-radius: 12px; background: var(--surface-alt); }
.gw-hang span, .gw-card span { overflow: hidden; padding: 0 2px; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.gw-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.gw-grid .gw-card { width: auto; }
.gw-outfits { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.gw-outfit { overflow: hidden; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.gw-outfit-art { aspect-ratio: 1; background: var(--surface-alt); }
.gw-outfit footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; }
.gw-outfit b { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.gw-detail { display: grid; gap: 12px; }
.gw-detail img { width: 100%; max-height: 240px; object-fit: contain; border-radius: 12px; background: var(--surface-alt); }
.gw-detail dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 0; }
.gw-detail dt { color: var(--muted); }
.gw-detail dd { margin: 0; }
@media (min-width: 768px) { .gw-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); } .gw-outfits { grid-template-columns: repeat(4, minmax(0, 1fr)); } .gw-hang { width: 132px; } }
</style>
