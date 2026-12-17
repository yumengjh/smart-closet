<script setup lang="ts">
// 游客外壳：和已登录用户同一套顶栏与底部胶囊（今天 / 衣柜 / ＋ / 试穿 / 我的），但没有账号、次数、任务与助手面板。
// 「＋」和「问鱼搭」点了弹出注册面板；⌘K / Ctrl K 同样。页面内容只由游客版页面提供。
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { MessageOutlined, PlusOutlined } from '@ant-design/icons-vue'
import NavGlyph from '../shell/NavGlyph.vue'
import ThemeToggle from '../components/ThemeToggle.vue'
import SoundToggle from '../components/SoundToggle.vue'
import GuestAuthSheet from './GuestAuthSheet.vue'
import { LOCAL_NOTE, PRIVACY_NOTE } from './reasons'
import { useGuestStore } from './store'

const route = useRoute(); const guest = useGuestStore()
const frameStyle = { '--sidebar-w': '0px' }
type NavItem = { path: string; label: string; glyph: 'today' | 'wardrobe' | 'try' | 'me'; mobile: number }
const navItems: NavItem[] = [
  { path: '/today', label: '今天', glyph: 'today', mobile: 0 }, { path: '/wardrobe', label: '衣柜', glyph: 'wardrobe', mobile: 10 },
  { path: '/try', label: '试穿', glyph: 'try', mobile: 30 }, { path: '/settings', label: '我的', glyph: 'me', mobile: 40 },
]
const ACTIVE: Record<string, string[]> = { '/today': ['/today', '/start'], '/wardrobe': ['/wardrobe'], '/try': ['/try'], '/settings': ['/settings', '/help'] }
const isActive = (path: string) => (ACTIVE[path] ?? [path]).some(prefix => route.path === prefix || route.path.startsWith(`${prefix}/`))

// 胶囊里的当前页底色：量一下当前项的位置，和已登录外壳同一个做法（首次不做动画）。
const nav = ref<HTMLElement | null>(null)
const indicator = ref<{ x: number; y: number; w: number; h: number; instant: boolean } | null>(null)
const wide = window.matchMedia('(min-width: 1024px)')
function place() {
  const bar = nav.value, link = bar?.querySelector<HTMLElement>(':scope > a.active')
  if (!bar || !link || !link.getBoundingClientRect().width) { indicator.value = null; return }
  const base = bar.getBoundingClientRect()
  if (wide.matches) { const box = link.getBoundingClientRect(); indicator.value = { x: box.left - base.left, y: box.top - base.top, w: box.width, h: box.height, instant: !indicator.value }; return }
  const glyph = link.querySelector<HTMLElement>('.nav-glyph-box'); if (!glyph) return
  const box = glyph.getBoundingClientRect(), w = box.width + 26, h = box.height + 8
  indicator.value = { x: box.left - base.left + box.width / 2 - w / 2, y: box.top - base.top + box.height / 2 - h / 2, w, h, instant: !indicator.value }
}
watch([() => route.path, nav], () => { void nextTick(place) }, { immediate: true })
const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => place())
watch(nav, (el, old) => { if (old) resize?.unobserve(old); if (el) resize?.observe(el) })
function keys(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); guest.openAuth('ASSISTANT', 'nav') }
}
onMounted(() => { window.addEventListener('resize', place); window.addEventListener('keydown', keys) })
onUnmounted(() => { window.removeEventListener('resize', place); window.removeEventListener('keydown', keys); resize?.disconnect() })
const showLocalNote = computed(() => ['/start', '/settings'].includes(route.path))
</script>
<template>
  <div class="app-frame guest-frame" :style="frameStyle">
    <main class="main-area">
      <header class="topbar">
        <div class="topbar-lead">
          <RouterLink to="/today" class="brand-lockup" aria-label="鱼搭首页">
            <span class="brand-mark"><img src="/yuda-logo-192.png" alt="" /></span>
            <span class="brand-text"><strong>鱼搭</strong></span>
          </RouterLink>
          <div id="topbar-page" class="topbar-page"></div>
        </div>
        <div class="topbar-actions">
          <span class="topbar-prefs"><ThemeToggle /><SoundToggle /></span>
          <a-button class="guest-ask-top" type="text" shape="circle" aria-label="问鱼搭" @click="guest.openAuth('ASSISTANT', 'nav')"><MessageOutlined /></a-button>
          <a-button type="text" @click="guest.openAuth('ME', 'nav')">登录</a-button>
          <a-button type="primary" @click="guest.openAuth('ME', 'nav')">注册</a-button>
        </div>
      </header>
      <section class="route-content">
        <p v-if="showLocalNote" class="guest-local-note">{{ LOCAL_NOTE }}</p>
        <RouterView />
        <p class="guest-privacy">{{ PRIVACY_NOTE }}<RouterLink to="/help?article=05-account">隐私政策</RouterLink></p>
      </section>
      <GuestAuthSheet />
    </main>
    <nav ref="nav" class="mobile-nav shell-dock" aria-label="主导航">
      <RouterLink v-for="(item, index) in navItems" :key="item.path" :to="item.path" :class="{ active: isActive(item.path) }" :style="{ order: index * 10, '--mobile-order': item.mobile }" :aria-current="isActive(item.path) ? 'page' : undefined">
        <NavGlyph :name="item.glyph" :active="isActive(item.path)" /><span>{{ item.label }}</span>
      </RouterLink>
      <a-button class="mobile-add" aria-label="添加" @click="guest.openAuth('ADD', 'nav')">
        <em class="mobile-add-disc"><svg class="mobile-add-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></em>
        <b class="mobile-add-text">添加</b>
      </a-button>
      <a class="dock-add" role="button" tabindex="0" aria-label="添加衣物" @click.prevent="guest.openAuth('ADD', 'nav')" @keydown.enter.prevent="guest.openAuth('ADD', 'nav')"><PlusOutlined /><span>添加</span></a>
      <span class="dock-sep" aria-hidden="true"></span>
      <span class="dock-assistant-slot"><a-button class="guest-ask-dock" shape="round" @click="guest.openAuth('ASSISTANT', 'nav')"><MessageOutlined /> 问鱼搭</a-button></span>
      <span v-if="indicator" class="mobile-nav-indicator" :class="{ instant: indicator.instant }" :style="{ width: `${indicator.w}px`, height: `${indicator.h}px`, transform: `translate(${indicator.x}px, ${indicator.y}px)` }" aria-hidden="true"></span>
    </nav>
  </div>
</template>
<style scoped>
.topbar-lead { display: flex; flex: 1; align-items: center; gap: 14px; min-width: 0; margin-right: auto; }
.topbar-prefs { display: contents; }
.brand-lockup { display: flex; flex: none; align-items: center; gap: 10px; color: var(--ink); }
.brand-mark { display: grid; place-items: center; flex: none; width: 38px; height: 38px; border-radius: 12px; background: var(--accent-soft); }
.brand-mark img { display: block; width: 30px; height: 24px; object-fit: contain; }
.brand-text strong { font-size: 19px; font-weight: 650; letter-spacing: .04em; }
.topbar-page { display: flex; align-items: center; gap: 14px; min-width: 0; overflow: hidden; }
.topbar-page:not(:empty)::before { content: ''; flex: none; width: 1px; height: 18px; background: var(--line); }
.guest-ask-top { display: none; }
.guest-local-note { margin: 0 0 8px; color: var(--muted-subtle); font-size: 12px; text-align: center; }
.guest-privacy { margin: 28px 0 0; color: var(--muted-subtle); font-size: 12px; text-align: center; }
.guest-privacy a { margin-left: 2px; color: var(--muted); text-decoration: underline; }
@media (max-width: 1023px) { .guest-ask-top { display: inline-flex; align-items: center; justify-content: center; } }
@media (max-width: 767px) { .topbar-page:not(:empty)::before { display: none; } .topbar-prefs { display: none; } .brand-text { display: none; } .brand-mark { width: 34px; height: 34px; } }
</style>
