<script setup lang="ts">
// 游客版“试穿”（/try 与 /try/album 共用）：上身图、形象、作品的样张；“做张图”“镜头试穿”点了弹出注册面板。入口关掉的那段不显示。
import { computed, onMounted, ref } from 'vue'
import PageTitle from '../shell/PageTitle.vue'
import { mediaUrl } from '../services/urls'
import { VARIANT_LABEL, type GuestVariant } from './types'
import { useGuestStore } from './store'

const guest = useGuestStore()
type Shot = { id: string; title: string; thumb: string; image: string }
const sections = computed(() => {
  const v = guest.showcase, e = guest.entries
  if (!v) return []
  return [
    { key: 'renders', title: '上身图', hint: '存好的搭配，穿在人物身上的样子。', on: e.renders, shots: v.renders.map<Shot>(r => ({ id: r.id, title: r.name || '上身图', thumb: r.thumbUrl, image: r.imageUrl })) },
    { key: 'models', title: '形象', hint: '做上身图和创作用的人物形象。', on: e.models, shots: v.models.map<Shot>(m => ({ id: m.id, title: m.name || '形象', thumb: m.thumbUrl, image: m.imageUrl })) },
    { key: 'creations', title: '作品', hint: '用搭配做出来的各种效果。', on: e.creations, shots: v.creations.map<Shot>(c => ({ id: c.id, title: c.effect || '作品', thumb: c.thumbUrl, image: c.imageUrl })) },
  ].filter(s => s.on && s.shots.length)
})
const opened = ref<Shot | null>(null)
onMounted(() => { void guest.ensureSnapshot() })
</script>
<template>
  <PageTitle title="试穿" />
  <div class="gt">
    <div class="gt-actions">
      <a-button type="primary" size="large" @click="guest.openAuth('RENDER', 'card')">做张图</a-button>
      <a-button size="large" @click="guest.openAuth('LIVE', 'card')">镜头试穿</a-button>
      <a-segmented v-if="guest.variants.length > 1" :value="guest.variant" :options="guest.variants.map(v => ({ value: v, label: VARIANT_LABEL[v] }))" @change="(v: unknown) => guest.setVariant(v as GuestVariant)" />
    </div>
    <a-skeleton v-if="guest.snapshotLoading && !guest.showcase" active :paragraph="{ rows: 8 }" />
    <a-empty v-else-if="!sections.length" :description="guest.snapshotError || '示例图还在准备中。'" />
    <section v-for="s in sections" :key="s.key" class="gt-section">
      <h2>{{ s.title }}</h2>
      <p>{{ s.hint }}</p>
      <div class="gt-grid"><button v-for="shot in s.shots" :key="shot.id" type="button" class="gt-shot" :aria-label="shot.title" @click="opened = shot"><img v-image-loading :src="mediaUrl(shot.thumb)" :alt="shot.title" loading="lazy" decoding="async" /></button></div>
    </section>
    <a-modal :open="Boolean(opened)" :title="opened?.title" :footer="null" centered :width="420" @cancel="opened = null">
      <img v-if="opened" class="gt-big" :src="mediaUrl(opened.image)" :alt="opened.title" />
    </a-modal>
  </div>
</template>
<style scoped>
.gt { display: flex; flex-direction: column; gap: 14px; }
.gt-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.gt-section h2 { margin: 6px 0 0; font-size: 17px; font-weight: 650; }
.gt-section p { margin: 2px 0 10px; color: var(--muted); font-size: 13px; }
.gt-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.gt-shot { padding: 0; border: 0; border-radius: 12px; overflow: hidden; background: var(--surface-alt); cursor: pointer; }
.gt-shot img { display: block; width: 100%; aspect-ratio: 3 / 4; object-fit: cover; }
.gt-big { display: block; width: 100%; max-height: 70vh; object-fit: contain; }
@media (min-width: 768px) { .gt-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
</style>
