// 账号偏好（server docs/design/2026-12-02-账号偏好：打开页与衣柜展示方式设计.md）：打开鱼搭先看哪一页、
// 上次离开的页面与衣柜平铺/衣架，跟随账号、换设备也一样。种草叫法也在同一行偏好里，共用这一份缓存。
import { ref } from 'vue'
import type { Router } from 'vue-router'
import { closetApi, type ClosetPreferences, type ClosetPreferencesPatch, type StartPage, type WardrobeLayout, type WardrobeViewPref } from '../services/api'
import { compactView, sameView } from '../wardrobe/viewPreference'

export const START_PAGE_OPTIONS: { value: StartPage; label: string }[] = [
  { value: 'today', label: '今天' },
  { value: 'wardrobe', label: '衣柜' },
  { value: 'outfits', label: '搭配' },
  { value: 'try', label: '试穿' },
  { value: 'settings', label: '我的' },
  { value: 'last', label: '上次离开的页面' },
]
const START_PATHS: Record<Exclude<StartPage, 'last'>, string> = { today: '/today', wardrobe: '/wardrobe', outfits: '/outfits', try: '/try', settings: '/settings' }
/** Same whitelist as the server: no sign-in, admin, camera (/try-on) or one-off flows, and never a query string. */
const REMEMBERED = /^\/(today|wardrobe|outfits|try|try\/album|inspirations|collections|settings|trash|pending|tasks|help|vip|(garment|outfits|inspirations|collections)\/[A-Za-z0-9-]{1,64})$/

export const accountPreferences = ref<ClosetPreferences | null>(null)

// 衣柜平铺/衣架在本机缓存一份账号上的值，进衣柜时偏好还没读到也不闪；v1 是改版前只记本机的选择，迁移一次后删掉。
const LAYOUT_CACHE_KEY = 'yuda.wardrobe-layout.v2'
const LEGACY_LAYOUT_KEY = 'yuda.wardrobe-layout.v1'
const readLayout = (key: string): WardrobeLayout | null => { try { const value = localStorage.getItem(key); return value === 'rack' || value === 'grid' ? value : null } catch { return null } }
export const cachedWardrobeLayout = (): WardrobeLayout => accountPreferences.value?.wardrobeLayout ?? readLayout(LAYOUT_CACHE_KEY) ?? 'grid'
// 衣柜排序与筛选（V96）同样缓存一份账号上的值；null 表示账号还没存过。
const VIEW_CACHE_KEY = 'yuda.wardrobe-view-pref.v1'
export function cachedWardrobeView(): WardrobeViewPref | null {
  if (accountPreferences.value) return accountPreferences.value.wardrobeView
  try { const raw = localStorage.getItem(VIEW_CACHE_KEY); return raw ? JSON.parse(raw) as WardrobeViewPref : null } catch { return null }
}
function apply(view: ClosetPreferences) {
  accountPreferences.value = view
  try {
    localStorage.setItem(LAYOUT_CACHE_KEY, view.wardrobeLayout)
    if (view.wardrobeView) localStorage.setItem(VIEW_CACHE_KEY, JSON.stringify(view.wardrobeView)); else localStorage.removeItem(VIEW_CACHE_KEY)
  } catch { /* storage blocked */ }
}

let viewDraft: WardrobeViewPref | null = null
let viewTimer = 0
/** Saves the wardrobe's sort and filters shortly after they settle; nothing is sent when the account already has them. */
export function saveWardrobeView(view: WardrobeViewPref, force = false) {
  window.clearTimeout(viewTimer)
  const current = accountPreferences.value
  if (!force && current && sameView(current.wardrobeView, view)) { viewDraft = null; return }
  viewDraft = compactView(view)
  viewTimer = window.setTimeout(flushWardrobeView, 800)
}
export function flushWardrobeView() {
  window.clearTimeout(viewTimer)
  const view = viewDraft
  viewDraft = null
  if (view) void saveAccountPreferences({ wardrobeView: view }).catch(() => { /* this session keeps its choice */ })
}
/**
 * Someone who picked 衣架 on this device before layouts followed the account keeps it: the account takes it over once,
 * unless it already says 衣架. Returns the layout to show.
 */
export async function adoptLegacyLayout(view: ClosetPreferences): Promise<WardrobeLayout> {
  const legacy = readLayout(LEGACY_LAYOUT_KEY)
  if (!legacy) return view.wardrobeLayout
  try { localStorage.removeItem(LEGACY_LAYOUT_KEY) } catch { /* storage blocked */ }
  if (legacy !== 'rack' || view.wardrobeLayout === 'rack') return view.wardrobeLayout
  try { return (await saveAccountPreferences({ wardrobeLayout: 'rack' })).wardrobeLayout } catch { return 'rack' }
}

let loading: Promise<ClosetPreferences | null> | null = null

/** Loads once per page session (or again with force); a failure resolves null and is retried next time. */
export function loadAccountPreferences(force = false): Promise<ClosetPreferences | null> {
  if (loading && !force) return loading
  const current = closetApi.preferences().then(view => { apply(view); return view }).catch(() => { if (loading === current) loading = null; return null })
  loading = current
  return current
}

export async function saveAccountPreferences(patch: ClosetPreferencesPatch) {
  const view = await closetApi.savePreferences(patch)
  apply(view)
  loading = Promise.resolve(view)
  return view
}

/** Signing out or switching accounts must not carry the previous account's preferences. */
export function resetAccountPreferences() {
  accountPreferences.value = null
  loading = null
  pending = null
  sent = null
  window.clearTimeout(timer)
  viewDraft = null
  window.clearTimeout(viewTimer)
  try { localStorage.removeItem(LAYOUT_CACHE_KEY); localStorage.removeItem(VIEW_CACHE_KEY) } catch { /* storage blocked */ }
}

/** Where “/” and a finished sign-in lead. Unknown or unreadable preferences fall back to 今天. */
export async function landingPath() {
  const view = await loadAccountPreferences()
  if (!view) return '/today'
  if (view.startPage === 'last') return view.lastPage && REMEMBERED.test(view.lastPage) ? view.lastPage : '/today'
  return START_PATHS[view.startPage] || '/today'
}

let pending: string | null = null
let sent: string | null = null
let timer = 0

function flush() {
  window.clearTimeout(timer)
  const path = pending
  pending = null
  if (!path || accountPreferences.value?.startPage !== 'last') return
  sent = path
  closetApi.savePreferences({ lastPage: path })
    .then(apply)
    .catch(() => { if (sent === path) sent = null })
}

/** Only accounts that chose “上次离开的页面” send anything: about a second after settling on a page, and right away when the tab goes to the background. */
function rememberPage(path: string) {
  const view = accountPreferences.value
  if (view?.startPage !== 'last' || !REMEMBERED.test(path)) return
  window.clearTimeout(timer)
  if (path === (sent ?? view.lastPage)) { pending = null; return }
  pending = path
  timer = window.setTimeout(flush, 1000)
}

export function installPageMemory(router: Router) {
  router.afterEach((to, _from, failure) => { if (!failure) rememberPage(to.path) })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden') return; if (pending) flush(); if (viewDraft) flushWardrobeView() })
}
