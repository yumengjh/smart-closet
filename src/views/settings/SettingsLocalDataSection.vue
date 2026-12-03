<script setup lang="ts">
// 本机数据：清空图片缓存、清空这台设备上的全部数据（需要二次确认，之后重新登录）。云端数据不受影响。
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { App } from 'ant-design-vue'
import { useClosetStore } from '../../stores/closet'
import { cacheUsageBytes, clearAllLocalData, clearImageCache, megabytes } from '../../services/localData'

const { message } = App.useApp()
const closet = useClosetStore(), router = useRouter()
const usage = ref<number | null>(null)
const clearingImages = ref(false), clearingAll = ref(false), confirmOpen = ref(false)

async function refreshUsage() { usage.value = await cacheUsageBytes() }
onMounted(refreshUsage)

async function clearImages() {
  if (clearingImages.value) return
  clearingImages.value = true
  try { await clearImageCache(); message.success('已清空，图片会重新加载'); await refreshUsage() }
  catch { message.error('没有清空成功，请再试一次。') }
  finally { clearingImages.value = false }
}

async function clearAll() {
  if (clearingAll.value) return
  clearingAll.value = true
  try {
    // 先登出（需要会话与 CSRF），再清本机；登出失败也要继续清，云端会话过期后自然失效。
    try { await closet.signOut() } catch { closet.clearSession() }
    await clearAllLocalData()
    confirmOpen.value = false
    await router.replace('/login')
  } finally { clearingAll.value = false }
}
</script>

<template>
  <div class="settings-section-content">
    <section class="settings-group">
      <header class="settings-group-head"><div><h3>图片缓存</h3><p v-if="usage !== null">本机缓存约 {{ megabytes(usage) }} MB</p><p v-else>图片看过会缓存在本机，清空后重新加载。</p></div></header>
      <a-button :loading="clearingImages" @click="clearImages">清空图片缓存</a-button>
    </section>
    <section class="settings-group">
      <header class="settings-group-head"><div><h3>全部本机数据</h3><p>只清理这台设备上的缓存和设置，云端的衣柜与搭配不受影响。</p></div></header>
      <a-button danger @click="confirmOpen = true">清空本机全部数据</a-button>
    </section>
    <a-modal v-model:open="confirmOpen" title="清空本机全部数据" ok-text="清空并退出登录" cancel-text="取消" :confirm-loading="clearingAll" :ok-button-props="{ danger: true }" :mask-closable="!clearingAll" @ok="clearAll">
      <p>只清理这台设备上的缓存和设置。衣柜、搭配和账号数据都在云端，不会删除。清理后需要重新登录。</p>
    </a-modal>
  </div>
</template>
