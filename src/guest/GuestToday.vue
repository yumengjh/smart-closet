<script setup lang="ts">
// 游客版“今天”：快照里预先算好的穿搭，按日期决定从第几套开始，左滑在本机换下一套，不发请求，也不写任何推荐反馈或信号。
// 右滑、点 ☆ 或“想穿这套”：记进本机“想穿”，并弹出注册面板。游客期间只走游客埋点。
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { App as AntApp } from 'ant-design-vue'
import { RightOutlined } from '@ant-design/icons-vue'
import PageTitle from '../shell/PageTitle.vue'
import CoverDeck from '../today/CoverDeck.vue'
import type { RecommendedOutfit } from '../recommend/types'
import { TODAY_OCCASIONS } from '../today/deck'
import { trackGuest } from '../services/analytics'
import { addWant, MAX_WANTS } from './local'
import { todayCards } from './logic'
import { VARIANT_LABEL, type GuestOccasion, type GuestVariant } from './types'
import { useGuestStore } from './store'

const router = useRouter(); const guest = useGuestStore(); const { message } = AntApp.useApp()
const index = ref(0)
const occasion = computed(() => guest.prefs.occasion)
const title = computed(() => `${TODAY_OCCASIONS.find(o => o.value === occasion.value)?.label ?? ''}搭配`)
const cards = computed(() => todayCards(guest.showcase, occasion.value, title.value, new Date()))
const outfits = computed(() => cards.value as unknown as RecommendedOutfit[])
onMounted(() => { void guest.ensureSnapshot() })

function chooseOccasion(value: GuestOccasion) { if (value === occasion.value) return; guest.setOccasion(value); index.value = 0 }
function chooseVariant(value: GuestVariant) { guest.setVariant(value); index.value = 0 }
function next() { index.value = outfits.value.length ? (index.value + 1) % outfits.value.length : 0 }
function skip() { trackGuest('swipe', { dir: 'left', occasion: occasion.value }); next() }
function want(outfit: RecommendedOutfit, via: 'swipe' | 'button' | 'save') {
  if (via === 'swipe') trackGuest('swipe', { dir: 'right', occasion: occasion.value })
  const result = addWant(guest.data, { kind: 'SHOWCASE', outfitId: outfit.key })
  if (result.status === 'full') message.info(`这台设备上最多存 ${MAX_WANTS} 套，注册后不限`)
  else { guest.save(result.data); guest.firstSaveTip(text => message.info(text)) }
  guest.openAuth('WANT', 'card')
  if (via !== 'save') next()
}
function tryIt() { trackGuest('try_open', { step: 'sex' }); void router.push('/start') }
</script>
<template>
  <PageTitle title="今天" />
  <div class="guest-today">
    <button v-if="guest.entries.try" type="button" class="guest-banner" @click="tryIt"><span>这是示例衣柜搭的，换成你的衣服试试 →</span><RightOutlined /></button>
    <a-segmented v-if="guest.variants.length > 1" class="guest-variants" :value="guest.variant" :options="guest.variants.map(v => ({ value: v, label: VARIANT_LABEL[v] }))" @change="(v: unknown) => chooseVariant(v as GuestVariant)" />
    <a-segmented class="guest-occasions" :value="occasion" :options="TODAY_OCCASIONS.map(o => ({ value: o.value, label: o.label }))" block @change="(v: unknown) => chooseOccasion(v as GuestOccasion)" />
    <a-skeleton v-if="guest.snapshotLoading && !guest.showcase" active :paragraph="{ rows: 8 }" />
    <a-empty v-else-if="!outfits.length" :description="guest.snapshotError || '这个场合暂时没有示例搭配，换个场合看看。'" />
    <CoverDeck v-else guest :outfits="outfits" :index="index" @skip="skip" @wear="(o, _el, via) => want(o, via)" @save="o => want(o, 'save')" @open="() => {}" />
  </div>
</template>
<style scoped>
.guest-today { display: flex; flex-direction: column; gap: 12px; max-width: 520px; margin: 0 auto; }
.guest-banner { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 10px 14px; border: 0; border-radius: 12px; color: var(--ink); background: var(--surface-alt); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.guest-variants { align-self: center; }
.guest-occasions { width: 100%; }
</style>
