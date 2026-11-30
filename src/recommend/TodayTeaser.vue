<script setup lang="ts">
import { computed } from 'vue'
import { RightOutlined } from '@ant-design/icons-vue'
import { useClosetStore } from '../stores/closet'
import OutfitCollage from '../today/OutfitCollage.vue'
import { dailyPreview } from './session'

/** Uses a daily result already shown on this device and keeps the recommendation entry available on cold visits. */
const emit = defineEmits<{ open: [] }>()
const closet = useClosetStore()
const outfit = computed(() => dailyPreview(closet.user?.username ?? ''))
</script>

<template>
  <a-button class="today-teaser" block @click="emit('open')">
    <span v-if="outfit" class="today-teaser-thumb"><OutfitCollage :pieces="outfit.garments" :size="160" :title="outfit.name" /></span>
    <span class="today-teaser-copy">
      <template v-if="outfit"><small>今天穿什么 · 为你挑的一套</small><strong>{{ outfit.name }}</strong><em>{{ outfit.highlights[0] || '按今天的场景和天气算出' }}</em></template>
      <strong v-else>今天穿什么</strong>
    </span>
    <span class="today-teaser-more">{{ outfit ? '看更多' : '查看搭配' }}<RightOutlined /></span>
  </a-button>
</template>

<style scoped>
.today-teaser.ant-btn { display: flex; align-items: center; gap: 14px; height: auto; margin: 0 0 18px; padding: 10px 14px; text-align: left; border-radius: var(--radius-lg, 14px); }
.today-teaser-thumb { flex: none; width: 56px; aspect-ratio: 4 / 5; overflow: hidden; border-radius: var(--radius-lg, 14px); background: var(--surface-alt); }
.today-teaser-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; line-height: 1.4; }
.today-teaser-copy small { color: var(--muted-copy); font-size: 12px; }
.today-teaser-copy strong { font-size: 15px; font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.today-teaser-copy em { font-style: normal; font-size: 13px; color: var(--muted-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.today-teaser-more { flex: none; display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: var(--muted-strong); }
</style>
