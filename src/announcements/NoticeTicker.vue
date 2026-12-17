<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import './notice.css'
import NoticeStrip from './NoticeStrip.vue'
import { useAnnouncementStore } from './store'

/**
 * 全站顶部横幅（TOP_BAR，登录后主界面）：展示交给 NoticeStrip（与登录页同一个横幅）。
 * 脱离文档流（用户 2026-12-17 要求）：Teleport 到 body、fixed 在屏幕上方居中，不推开页面；页面在顶部时停在顶栏下方，
 * 往下滚过顶栏后贴到屏幕顶端。
 */
const store = useAnnouncementStore()
const items = computed(() => store.visibleFor('TOP_BAR'))
const docked = ref(false)
const onScroll = () => { docked.value = window.scrollY > 40 }
onMounted(() => { onScroll(); window.addEventListener('scroll', onScroll, { passive: true }) })
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
</script>
<template>
  <Teleport to="body">
    <Transition name="nt-in">
      <div v-if="items.length" class="nt-dock" :class="{ docked }">
        <NoticeStrip :items="items" slot-key="TOP_BAR" @open="n => store.openDetail(n, 'TOP_BAR')" @dismiss="n => store.dismiss(n, 'TOP_BAR')" />
      </div>
    </Transition>
  </Teleport>
</template>
<style scoped>
.nt-dock { --nt-top: 74px; position: fixed; z-index: 45; top: calc(env(safe-area-inset-top, 0px) + var(--nt-top)); left: 50%; width: min(560px, calc(100vw - 24px)); transform: translateX(-50%); transition: top 260ms var(--notice-out); }
.nt-dock.docked { --nt-top: 8px; }
.nt-in-enter-active { transition: opacity 320ms var(--notice-out), transform 420ms var(--notice-spring); }
.nt-in-leave-active { transition: opacity 180ms ease-in, transform 180ms ease-in; }
.nt-in-enter-from, .nt-in-leave-to { opacity: 0; transform: translate(-50%, -14px) scale(.96); }
@media (max-width: 767px) { .nt-dock { --nt-top: 62px; } .nt-dock.docked { --nt-top: 8px; } }
@media (prefers-reduced-motion: reduce) {
  .nt-dock { transition: none; }
  .nt-in-enter-active, .nt-in-leave-active { transition: opacity 150ms linear !important; }
  .nt-in-enter-from, .nt-in-leave-to { transform: translateX(-50%); }
}
</style>
