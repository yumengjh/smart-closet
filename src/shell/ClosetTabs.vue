<script setup lang="ts">
// 衣柜各页面共用顶部标签，底部胶囊统一高亮“衣柜”。
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
// Tabs 没有在 main.ts 全局注册（组件按需注册），这里本地引入，否则 <a-tabs> 不会渲染。
import { Tabs as ATabs } from 'ant-design-vue'

const ATabPane = ATabs.TabPane
defineProps<{ reviewCount?: number }>()
const route = useRoute()
const router = useRouter()
const tabs = [
  { key: '/wardrobe', tab: '衣服' },
  { key: '/outfits', tab: '搭配' },
  { key: '/inspirations', tab: '穿搭收藏' },
  { key: '/review', tab: '等你确认' },
]
const active = computed(() => tabs.find(t => route.path === t.key || route.path.startsWith(`${t.key}/`))?.key ?? '/wardrobe')
function go(key: string | number) {
  if (key !== active.value) void router.push(String(key))
}
</script>

<template>
  <a-tabs class="closet-tabs" :active-key="active" :tab-bar-gutter="20" aria-label="衣柜里的内容" @change="go">
    <a-tab-pane v-for="t in tabs" :key="t.key" :tab="t.key === '/review' && reviewCount ? `${t.tab} ${reviewCount}` : t.tab" />
  </a-tabs>
</template>

<style scoped>
.closet-tabs { margin: 0 0 10px; }
.closet-tabs :deep(.ant-tabs-nav) { margin: 0; }
.closet-tabs :deep(.ant-tabs-nav::before) { border-bottom-color: var(--line); }
.closet-tabs :deep(.ant-tabs-tab) { padding: 4px 0 10px; font-size: 15px; }
.closet-tabs :deep(.ant-tabs-tab .ant-tabs-tab-btn) { color: var(--muted); }
.closet-tabs :deep(.ant-tabs-tab-active .ant-tabs-tab-btn) { color: var(--ink); font-weight: 600; }
.closet-tabs :deep(.ant-tabs-ink-bar) { background: var(--ink); }
.closet-tabs :deep(.ant-tabs-content-holder) { display: none; }
@media (max-width: 767px) { .closet-tabs :deep(.ant-tabs-tab) { font-size: 16px; } }
</style>
