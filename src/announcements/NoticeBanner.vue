<script setup lang="ts">
import { computed } from 'vue'
import { Carousel as ACarousel } from 'ant-design-vue'
import NoticeCard from './NoticeCard.vue'
import { useAnnouncementStore } from './store'

/** 今天页、试穿页的横幅：多条（后台最多 3）时左右滑，不自动轮播；没有公告时什么都不渲染。 */
const props = defineProps<{ slotKey: 'TODAY_BANNER' | 'TRY_BANNER' }>()
const store = useAnnouncementStore()
const items = computed(() => store.visibleFor(props.slotKey))
</script>
<template>
  <section v-if="items.length" class="notice-banner" aria-label="公告">
    <ACarousel v-if="items.length > 1" :autoplay="false" :dots="true" class="notice-carousel">
      <div v-for="n in items" :key="`${n.id}:${n.contentVersion}`" class="notice-slide"><NoticeCard :notice="n" :slot-key="slotKey" @open="store.openDetail(n, slotKey)" @dismiss="store.dismiss(n, slotKey)" /></div>
    </ACarousel>
    <NoticeCard v-else :notice="items[0]" :slot-key="slotKey" @open="store.openDetail(items[0], slotKey)" @dismiss="store.dismiss(items[0], slotKey)" />
  </section>
</template>
<style scoped>
.notice-banner { margin: 0 0 14px; }
.notice-slide { padding-bottom: 2px; }
.notice-carousel :deep(.slick-dots) { position: static; margin: 6px 0 0; }
.notice-carousel :deep(.slick-dots li button) { background: var(--muted-subtle); }
@media (prefers-reduced-motion: reduce) { .notice-carousel :deep(.slick-track) { transition: none !important; } }
</style>
