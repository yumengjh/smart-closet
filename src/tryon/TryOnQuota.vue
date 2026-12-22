<script setup lang="ts">
import { computed } from 'vue'
import { duration, type Capabilities } from './api'
import { useBillingStore } from '../billing/store'
import { realtimePrice } from '../billing/model'
import { isNative } from '../services/native'

const props = defineProps<{ remaining: number; points?: Capabilities['points']; tierPrice?: string; needsPoints?: boolean }>()
const billing = useBillingStore()
const price = computed(() => props.tierPrice ?? realtimePrice(billing.realtime))
const pointsHint = computed(() => {
  // Prices only come from the quote, so hidden prices cannot leak through capabilities.
  if (!billing.realtime?.enabled || !price.value) return ''
  const paidSeconds = props.points?.paidSeconds || 0
  if (props.remaining <= 0) return paidSeconds > 0 ? `将使用点数，约可试穿 ${Number((paidSeconds / 60).toFixed(2))} 分钟 · ${price.value}` : `免费时长已用完，点数不足 · ${price.value}`
  return `${price.value}${paidSeconds > 0 ? ` · 另可试穿约 ${Number((paidSeconds / 60).toFixed(2))} 分钟` : ''}`
})
const inApp = isNative()
const insufficient = computed(() => props.tierPrice !== undefined ? props.needsPoints : !!pointsHint.value && props.remaining <= 0 && !props.points?.paidSeconds)
</script>

<template>
  <span>今日剩余 {{ duration(remaining) }}<template v-if="pointsHint"><br /><span class="points">{{ pointsHint }}</span></template><button v-if="insufficient && !inApp" type="button" class="buy" @click="billing.purchase = 'tryon'">充值点数</button></span>
</template>

<style scoped>
.points { opacity: .85; }
.buy { min-height: 32px; margin-left: 6px; padding: 0 4px; font: inherit; font-weight: 700; color: inherit; background: none; border: 0; text-decoration: underline; text-underline-offset: 3px; }
</style>
