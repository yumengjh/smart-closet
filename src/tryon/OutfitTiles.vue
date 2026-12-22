<script setup lang="ts">
/** 搭配卡片：每件衣服各占一格、互不遮挡，不再叠成一张拼图。 */
import { computed } from 'vue'
import { thumbUrl } from '../services/urls'
import { outfitTiles } from './outfitTiles'
const props = defineProps<{ pieces: { id: string; role: string; displayUrl?: string | null }[]; max?: number; width?: number }>()
const tiles = computed(() => outfitTiles(props.pieces, props.max ?? 4))
</script>
<template>
  <span class="tiles" :class="`n${Math.min(4, tiles.shown.length)}`"><span v-for="(p, n) in tiles.shown" :key="p.id"><img v-image-loading :src="thumbUrl(p.displayUrl!, width ?? 240)" alt="" loading="lazy" /><small v-if="tiles.more && n === tiles.shown.length - 1">+{{ tiles.more }}</small></span></span>
</template>
<style scoped>
.tiles { display: grid; grid-template: repeat(2, minmax(0, 1fr)) / repeat(2, minmax(0, 1fr)); gap: var(--tile-gap, 6px); width: 100%; height: 100%; }
.tiles > span { position: relative; min-width: 0; min-height: 0; padding: var(--tile-pad, 8px); overflow: hidden; background: var(--tile-bg, #f1f1ef); border-radius: var(--tile-radius, 12px); }
.tiles img { display: block; width: 100%; height: 100%; object-fit: contain; }
.n1 > span { grid-area: 1 / 1 / 3 / 3; }
.n2 > span { grid-row: 1 / 3; }
.n3 > span:first-child { grid-row: 1 / 3; }
small { position: absolute; right: 6px; bottom: 6px; min-width: 26px; padding: 3px 7px; font-size: 12px; line-height: 1.3; text-align: center; color: #fff; background: #111d; border-radius: 8px; }
</style>
