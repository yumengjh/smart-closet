<script setup lang="ts">
// 注册面板（设计“用户端”）：从底部弹出，不整页跳转；关掉后回到原来的位置。点注册与登录各报一条游客埋点。
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { closetApi, type RegistrationMode } from '../services/api'
import { REASON_TEXT, SHEET_FOOT } from './reasons'
import { useGuestStore } from './store'

const router = useRouter(); const guest = useGuestStore()
const mode = ref<RegistrationMode | null>(null)
const text = computed(() => REASON_TEXT[guest.sheet.reason])
// 注册关闭（CLOSED）时只留登录；查不到就照常显示两个按钮。
const canRegister = computed(() => mode.value !== 'CLOSED')
onMounted(() => { void closetApi.registration().then(r => { mode.value = r.mode }, () => { mode.value = null }) })
function go(kind: 'register' | 'login') {
  guest.markAuthClick(kind)
  guest.closeAuth()
  void router.push({ path: kind === 'register' ? '/register' : '/login', query: { from: 'guest' } })
}
</script>
<template>
  <a-drawer :open="guest.sheet.open" placement="bottom" :height="330" :closable="false" :z-index="1500" class="guest-sheet" @close="guest.closeAuth()">
    <div class="guest-sheet-body">
      <h2>{{ text.title }}</h2>
      <p class="guest-sheet-text">{{ text.text }}</p>
      <div class="guest-sheet-actions">
        <a-button v-if="canRegister" type="primary" size="large" block @click="go('register')">注册</a-button>
        <a-button size="large" block @click="go('login')">登录</a-button>
      </div>
      <p v-if="guest.hasLocal" class="guest-sheet-foot">{{ SHEET_FOOT }}</p>
    </div>
  </a-drawer>
</template>
<style scoped>
.guest-sheet-body { display: flex; flex-direction: column; align-items: center; max-width: 420px; margin: 0 auto; text-align: center; }
.guest-sheet-body h2 { margin: 4px 0 6px; font-size: 22px; font-weight: 650; }
.guest-sheet-text { margin: 0 0 18px; color: var(--muted); font-size: 15px; }
.guest-sheet-actions { display: grid; width: 100%; gap: 10px; }
.guest-sheet-actions .ant-btn { height: 48px; }
.guest-sheet-foot { margin: 14px 0 0; color: var(--muted-subtle); font-size: 12px; }
</style>
