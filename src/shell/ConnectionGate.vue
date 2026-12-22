<script setup lang="ts">
/**
 * 应用里的网络状态（只在原生应用渲染，自制控件）：
 * 打开应用时连不上服务器，不能当成“没登录”，整页提示并在恢复后自动继续；用着用着断网，顶部一条细提示，恢复后收起。
 */
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useClosetStore } from '../stores/closet'
import MIcon from '../mirror/MIcon.vue'

const closet = useClosetStore(); const router = useRouter()
const offline = ref(!navigator.onLine), back = ref(false), busy = ref(false)
let timer = 0
async function retry() {
  if (busy.value || !closet.unreachable) return
  busy.value = true
  try { await closet.refreshUser(); if (!closet.unreachable) await router.replace('/') }
  finally { busy.value = false }
}
function lost() { clearTimeout(timer); back.value = false; offline.value = true }
function found() {
  if (offline.value) { back.value = true; timer = window.setTimeout(() => { back.value = false }, 2000) }
  offline.value = false; void retry()
}
function woke() { if (!document.hidden) void retry() }
onMounted(() => { window.addEventListener('offline', lost); window.addEventListener('online', found); document.addEventListener('visibilitychange', woke) })
onUnmounted(() => { clearTimeout(timer); window.removeEventListener('offline', lost); window.removeEventListener('online', found); document.removeEventListener('visibilitychange', woke) })
</script>

<template>
  <section v-if="closet.unreachable" class="cg-page" role="alert">
    <MIcon name="wifi" :size="40" />
    <h1>连不上鱼搭</h1>
    <p>检查一下网络，连上后会自动继续。</p>
    <button type="button" :disabled="busy" @click="retry">{{ busy ? '正在连接' : '再试一次' }}</button>
  </section>
  <div v-else-if="offline || back" class="cg-strip" :class="{ back }" role="status">{{ back ? '网络恢复了' : '没有网络' }}</div>
</template>

<style scoped>
.cg-page { position: fixed; inset: 0; z-index: 2000; display: grid; align-content: center; justify-items: center; gap: 12px; padding: 24px; text-align: center; color: var(--ink); background: var(--paper); }
.cg-page h1 { margin: 8px 0 0; font-size: 22px; font-weight: 650; }
.cg-page p { margin: 0; font-size: 14px; color: var(--muted-strong); }
.cg-page button { min-width: 160px; height: 48px; margin-top: 16px; border: 0; border-radius: 12px; font-size: 16px; color: var(--action-fg); background: var(--action-bg); }
.cg-page button:disabled { opacity: .6; }
.cg-page button:focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 3px; }
.cg-strip { position: sticky; top: 0; z-index: 44; padding: 6px 16px; font-size: 13px; line-height: 20px; text-align: center; color: var(--action-fg); background: var(--action-bg); }
.cg-strip.back { color: var(--ink); background: var(--surface-alt); }
</style>
