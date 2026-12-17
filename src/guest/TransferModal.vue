<script setup lang="ts">
// 注册或登录后的一键转移弹窗（设计“注册后一键转移”）：本机有单品、想穿或偏好时询问；用户确认才转。
// 「不用了」清掉本机记录；「以后再说」本次会话内不再弹，“我的”页里留一个入口。
import { computed, ref, watch } from 'vue'
import { App as AntApp } from 'ant-design-vue'
import { useClosetStore } from '../stores/closet'
import { guestCounts } from './local'
import { useGuestStore } from './store'
import { transferGuest } from './transfer'

const closet = useClosetStore(); const guest = useGuestStore(); const { message } = AntApp.useApp()
const busy = ref(false)
const counts = computed(() => guestCounts(guest.data))
// 登录状态变化（含刷新后已登录）时检查本机是否还有记录；游客体验关闭或没有记录时什么都不做，也不发请求。
watch(() => closet.user ? `${closet.user.username}:${closet.user.mustChangePassword}` : '', key => { if (key) void guest.offerTransfer() }, { immediate: true })

async function confirm() {
  busy.value = true
  try {
    const result = await transferGuest()
    guest.reload(); guest.transferOpen = false
    message.success(`已转到账号：${result.garments.imported + result.garments.skipped} 件单品、${result.outfits.saved} 套搭配`)
  } catch (cause) { message.error(cause instanceof Error ? cause.message : '没转成功，可以稍后再试。') }
  finally { busy.value = false }
}
function discard() { guest.clear(); guest.transferOpen = false }
</script>
<template>
  <a-modal :open="guest.transferOpen" title="把这台设备上的记录转到账号？" centered :closable="false" :mask-closable="false" :keyboard="false" :width="420" :z-index="2100">
    <p>
      <template v-if="counts.garments">挑过的 {{ counts.garments }} 件常见单品会收进衣柜，</template><template v-if="counts.outfits">{{ counts.outfits }} 套试搭会存成搭配，</template>风格偏好会填进你的风格（已有的不会被覆盖）。示例衣柜里的搭配不会转过去。
    </p>
    <template #footer>
      <a-button :disabled="busy" @click="discard">不用了</a-button>
      <a-button :disabled="busy" @click="guest.postponeTransfer()">以后再说</a-button>
      <a-button type="primary" :loading="busy" @click="confirm">转到账号</a-button>
    </template>
  </a-modal>
</template>
