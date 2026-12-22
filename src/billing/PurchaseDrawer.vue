<script setup lang="ts">
import { screenHeight } from '../domain/screen-height'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useBillingStore } from './store'
import ShopSection from './ShopSection.vue'
import { refreshTryOnAccess } from '../tryon/access'
import { isNative } from '../services/native'

const billing = useBillingStore()
const query = window.matchMedia('(max-width: 767px)')
const narrow = ref(query.matches)
const changed = () => { narrow.value = query.matches }
const imageOnly = computed(() => billing.purchase === 'image')
// 原生应用暂不开放购买（设计 N7）：只说明情况，不放套餐。
const inApp = isNative()
onMounted(() => query.addEventListener('change', changed))
onUnmounted(() => query.removeEventListener('change', changed))
async function paid() {
  billing.purchase = ''
  await Promise.all([billing.refresh(), refreshTryOnAccess()])
}
</script>

<template>
  <a-drawer :open="!!billing.purchase" :title="imageOnly ? '今天的次数用完了' : '点数不够了'" :placement="narrow ? 'bottom' : 'right'" :height="screenHeight('min(80dvh, 760px)')" :width="480" :destroy-on-close="true" root-class-name="billing-purchase-drawer" @close="billing.purchase = ''">
    <p v-if="inApp">{{ imageOnly ? '每天北京时间零点重置，明天再来。' : '当前点数不够这次使用。' }}</p>
    <template v-else>
      <p>{{ imageOnly ? '订阅可以提高每日图片次数，账号单独设置的上限优先。' : '可充值点数，或查看当前可用的订阅。' }}</p>
      <ShopSection :image-only="imageOnly" @paid="paid" />
      <p class="purchase-return">到账后返回原页面，再点一次开始。</p>
    </template>
  </a-drawer>
</template>

<style scoped>
p { color: var(--muted-strong); }
.purchase-return { margin-top: 24px; font-size: 13px; }
</style>
