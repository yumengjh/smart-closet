<script setup lang="ts">
// 游客页面顶部的提示条（设计“第二版”）：页面本身就是正式页面，这里只告诉游客“这是示例衣柜”，
// 一键去试搭「用你自己的衣服搭一套」，有多个分套时切换女生/男生。注册面板与顶栏、底部胶囊按钮见 GuestChrome.vue。
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { RightOutlined } from '@ant-design/icons-vue'
import { useGuestStore } from './store'
import { VARIANT_LABEL, type GuestVariant } from './types'

const guest = useGuestStore()
const options = computed(() => guest.variants.map(value => ({ value, label: VARIANT_LABEL[value] })))
const showSwitch = computed(() => options.value.length > 1)
</script>
<template>
  <div class="guest-banner" role="note">
    <RouterLink to="/start" class="guest-banner-text">这是示例衣柜搭的，换成你的衣服试试 <RightOutlined /></RouterLink>
    <a-segmented v-if="showSwitch" size="small" :value="guest.variant" :options="options" aria-label="示例衣柜" @change="(v: string | number) => guest.setVariant(v as GuestVariant)" />
  </div>
</template>
<style scoped>
.guest-banner { display: flex; align-items: center; justify-content: space-between; gap: 10px; max-width: 1180px; margin: 0 auto 12px; padding: 8px 14px; border-radius: 14px; background: var(--accent-soft); }
.guest-banner-text { min-width: 0; overflow: hidden; color: var(--ink); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.guest-banner-text .anticon { margin-left: 2px; font-size: 11px; color: var(--muted); }
</style>
