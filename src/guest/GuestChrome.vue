<script setup lang="ts">
// 游客在外壳里的顶栏与底部胶囊按钮：和已登录用户同一套位置（＋ 在胶囊里、问鱼搭在电脑胶囊最右侧、手机在顶栏右侧），
// 点了弹注册面板。⌘K / Ctrl K 同样。只在 ClosetShell 里 guestShown 时渲染，已登录用户的外壳不受影响。
import { onMounted, onUnmounted } from 'vue'
import { MessageOutlined, PlusOutlined } from '@ant-design/icons-vue'
import { useGuestStore } from './store'

const props = defineProps<{ part: 'top' | 'dock' }>()
const guest = useGuestStore()
function keys(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); guest.openAuth('ASSISTANT', 'nav') }
}
onMounted(() => { if (props.part === 'top') window.addEventListener('keydown', keys) })
onUnmounted(() => { if (props.part === 'top') window.removeEventListener('keydown', keys) })
</script>
<template>
  <template v-if="part === 'top'">
    <a-button class="guest-ask-top" type="text" shape="circle" aria-label="问鱼搭" @click="guest.openAuth('ASSISTANT', 'nav')"><MessageOutlined /></a-button>
    <a-button type="text" @click="guest.openAuth('ME', 'nav')">登录</a-button>
    <a-button type="primary" @click="guest.openAuth('ME', 'nav')">注册</a-button>
  </template>
  <template v-else>
    <a-button class="mobile-add" aria-label="添加" @click="guest.openAuth('ADD', 'nav')">
      <em class="mobile-add-disc"><svg class="mobile-add-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></em>
      <b class="mobile-add-text">添加</b>
    </a-button>
    <a class="dock-add" role="button" tabindex="0" aria-label="添加衣物" @click.prevent="guest.openAuth('ADD', 'nav')" @keydown.enter.prevent="guest.openAuth('ADD', 'nav')"><PlusOutlined /><span>添加</span></a>
    <span class="dock-sep" aria-hidden="true"></span>
    <span class="dock-assistant-slot"><a-button class="guest-ask-dock" shape="round" @click="guest.openAuth('ASSISTANT', 'nav')"><MessageOutlined /> 问鱼搭</a-button></span>
  </template>
</template>
<style scoped>
.guest-ask-top { display: none; }
@media (max-width: 1023px) { .guest-ask-top { display: inline-flex; align-items: center; justify-content: center; } }
</style>
