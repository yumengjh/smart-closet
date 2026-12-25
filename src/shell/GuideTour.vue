<script setup lang="ts">
import { useBackLayer } from './useBackLayer'
import { computed, h, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Tour as ATour } from 'ant-design-vue'
import { CameraOutlined, PictureOutlined, SearchOutlined, SkinOutlined } from '@ant-design/icons-vue'
import { useClosetStore } from '../stores/closet'
import { playSound } from '../services/sound'
import { tryOnAccess } from '../tryon/access'
import { wantedLabel } from '../wardrobe/wanted'
import { INTRO, TOUR_STEPS, canAutoStart, finishActions, guideSeen, markGuideSeen, needsNavigation, placementFor, planSteps, resolveStep, type Placement, type ResolvedStep, type TourStep } from '../onboarding/tour'
import { guideHeld, guideRunning } from '../onboarding/guideState'

/**
 * 新手指引（二期，smart-closet-server 设计 2026-12-03-新手指引二期）：给第一次打开鱼搭的人，包括评委。
 * 欢迎卡片先用一屏讲清鱼搭是什么（收 / 找 / 搭 / 看）；“带我逛一圈”后逐页高亮真实界面：
 * 今天（场合、搭配卡）→ ＋ → 衣柜（四栏、全部 / 已拥有 / 种草、衣架 / 平铺、搜索）→ 试穿（做张图、我的图、镜头试穿）→ 问鱼搭 → 我的。
 * 最后一张卡片按衣柜空不空给下一步。每个浏览器自动弹一次（GUIDE_KEY 按浏览器记），“我的 → 新手指引”随时重看。
 * 没开镜头试穿的账号不讲镜头试穿；可选的步骤元素不在屏上就跳过，其余换备选目标或居中显示，不会卡住。
 */
const closet = useClosetStore(); const route = useRoute(); const router = useRouter()
const phase = ref<'idle' | 'intro' | 'tour' | 'finish'>('idle')
const current = ref(0); const tourOpen = ref(false)
const plan = ref<TourStep[]>(TOUR_STEPS)
const resolved = ref<(ResolvedStep | null)[]>([])
const placements = ref<Placement[]>([])
const closetEmpty = ref(false)
let ticket = 0
const VERB_ICONS = { collect: CameraOutlined, find: SearchOutlined, match: SkinOutlined, look: PictureOutlined } as const

function element(selector: string | null) { const el = selector ? document.querySelector<HTMLElement>(selector) : null; return el && el.getClientRects().length ? el : null }
const sleep = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))

const tourSteps = computed(() => plan.value.map((step, index) => {
  const r = resolved.value[index]
  const selector = r?.selector ?? null
  return {
    title: h('span', { class: 'guide-step-title' }, [h('em', r?.kicker ?? step.kicker), r?.title ?? step.title]),
    description: r?.description ?? step.description,
    placement: placements.value[index] ?? 'bottom',
    // 没有目标时返回 null，Tour 居中显示。
    target: (() => element(selector)) as () => HTMLElement,
    nextButtonProps: { children: () => index === plan.value.length - 1 ? '好了' : '下一步' },
    prevButtonProps: { children: () => '上一步' },
  }
}))

// 打开某一步：需要换页就先把气泡收起来，等页面和目标出现再按目标位置放气泡。刚换页多等一会儿，“今天”的推荐还在加载时最多等 5 秒；
// 可选步骤（衣柜空着没有的控件、没配精选的分类）等不到就顺着方向跳过。
async function show(index: number, direction: 1 | -1 = 1) {
  const mine = ++ticket
  const step = plan.value[index]
  if (!step) { if (index >= plan.value.length) finishTour(); return }
  const navigated = needsNavigation(step, route.path)
  if (navigated) { tourOpen.value = false; await router.push({ path: step.route! }).catch(() => undefined) }
  const wait = step.id === 'deck' ? 5000 : navigated ? 2500 : step.optional ? 700 : 1500
  const deadline = Date.now() + wait
  while (Date.now() < deadline && !step.targets.some(t => element(t.selector))) { await sleep(120); if (mine !== ticket) return }
  if (mine !== ticket || phase.value !== 'tour') return
  const r = resolveStep(step, selector => !!element(selector), window.innerWidth >= 1024, wantedLabel.value)
  if (!r.selector && step.optional) { void show(index + direction, direction); return }
  if (step.id === 'deck') closetEmpty.value = r.selector === '.today-state'
  const el = element(r.selector)
  if (el) placements.value[index] = placementFor(el.getBoundingClientRect(), window.innerHeight)
  resolved.value[index] = r
  current.value = index; tourOpen.value = true
}

function start() {
  if (phase.value !== 'idle') return
  plan.value = planSteps({ live: Boolean(tryOnAccess.value?.enabled) })
  resolved.value = plan.value.map(() => null); placements.value = plan.value.map(() => 'bottom'); closetEmpty.value = false
  phase.value = 'intro'; guideRunning.value = true
}
function begin() { phase.value = 'tour'; playSound('tick'); void show(0) }
function change(index: number) { if (index !== current.value) void show(index, index > current.value ? 1 : -1) }
// 中途点 × 或“我自己逛”都算看过，不再自动弹；走完最后一步进入收尾卡片。
function reset() { ticket++; tourOpen.value = false; phase.value = 'idle'; guideRunning.value = false }
function stop() { reset(); markGuideSeen() }
useBackLayer(() => phase.value === 'tour', stop)
// Tour 在最后一步点“好了”时先发 close（会走到 stop）再发 finish，这里把阶段拨回收尾卡片。
function finishTour() { ticket++; tourOpen.value = false; phase.value = 'finish'; guideRunning.value = true; markGuideSeen() }
function act(key: 'presets' | 'add' | 'close') {
  stop()
  // 直接打开常见单品抽屉；衣柜页的同类引导弹窗就不用再弹一次了。
  if (key === 'presets') { try { localStorage.setItem('yuda.preset-onboarding.v1', 'done') } catch { /* storage blocked */ } void router.push('/wardrobe?presets=1') }
  else if (key === 'add') void router.push('/add')
}
const actions = computed(() => finishActions(closetEmpty.value))

// 自动弹出：这个浏览器没看过、不在全屏页、衣柜页的“常见单品”引导没开着。稍等片刻，让首屏先画完。
let autoTimer = 0
function maybeAuto() {
  window.clearTimeout(autoTimer)
  if (phase.value !== 'idle' || guideSeen() || !closet.user || closet.user.mustChangePassword) return
  autoTimer = window.setTimeout(() => { if (phase.value === 'idle' && !guideSeen() && !guideHeld.value && canAutoStart(route.path)) start() }, 1200)
}
watch([() => route.path, guideHeld], maybeAuto)
watch(() => closet.user?.username, () => { if (phase.value !== 'idle') reset(); maybeAuto() })

// 转屏、拉宽窗口后按新位置重放当前这一步（防抖，手机地址栏伸缩也会触发 resize）。
let resizeTimer = 0
function onResize() { window.clearTimeout(resizeTimer); resizeTimer = window.setTimeout(() => { if (phase.value === 'tour' && tourOpen.value) void show(current.value) }, 250) }
function onStart() { start() }
onMounted(() => { window.addEventListener('closet-guide-start', onStart); window.addEventListener('resize', onResize); maybeAuto() })
onUnmounted(() => { window.removeEventListener('closet-guide-start', onStart); window.removeEventListener('resize', onResize); window.clearTimeout(autoTimer); window.clearTimeout(resizeTimer); ticket++; guideRunning.value = false })
</script>

<template>
  <a-modal :open="phase === 'intro'" :footer="null" :closable="false" :mask-closable="false" centered :width="440" wrap-class-name="guide-card-wrap" @cancel="stop">
    <div class="guide-card">
      <img class="guide-logo" src="/yuda-logo-320.png" alt="鱼搭" />
      <h2>{{ INTRO.title }}</h2>
      <p class="guide-lead">{{ INTRO.lead }}</p>
      <ul class="guide-verbs">
        <li v-for="v in INTRO.verbs" :key="v.key"><span class="guide-verb"><component :is="VERB_ICONS[v.key]" /><b>{{ v.verb }}</b></span><small>{{ v.text }}</small></li>
      </ul>
      <ul class="guide-promises"><li v-for="p in INTRO.promises" :key="p">{{ p }}</li></ul>
      <div class="guide-actions">
        <a-button type="primary" size="large" block @click="begin">带我逛一圈 · 约 2 分钟</a-button>
        <a-button type="text" block @click="stop">我自己逛</a-button>
      </div>
    </div>
  </a-modal>

  <a-tour :current="current" :open="tourOpen" :steps="tourSteps" root-class-name="guide-tour" @change="change" @close="stop" @finish="finishTour">
    <template #indicatorsRender="{ current: at, total }"><span class="guide-count">{{ at + 1 }} / {{ total }}</span></template>
  </a-tour>

  <a-modal :open="phase === 'finish'" :footer="null" centered :width="400" wrap-class-name="guide-card-wrap" @cancel="stop">
    <div class="guide-card">
      <h2>可以开始了</h2>
      <p class="guide-lead">{{ closetEmpty ? '先放几件衣服进来，“今天”就会每天给你搭好。' : '入口都认识了，去挑一套今天穿的吧。' }}</p>
      <div class="guide-actions">
        <a-button v-for="a in actions" :key="a.key" :type="a.primary ? 'primary' : 'default'" size="large" block @click="act(a.key)">{{ a.label }}</a-button>
      </div>
      <p class="guide-foot">想再看一遍：我的 → 新手指引</p>
    </div>
  </a-modal>
</template>

<style>
/* The default 520px bubble runs off a phone screen; keep a 16px gutter on each side. */
.guide-tour.ant-tour { width: min(380px, calc(100vw - 32px)); }
.guide-tour .ant-tour-title { font-size: 16px; }
.guide-step-title { display: inline-flex; align-items: center; gap: 8px; }
.guide-step-title em { display: inline-grid; place-items: center; min-width: 26px; height: 22px; padding: 0 6px; border-radius: 6px; color: var(--action-fg); background: var(--action-bg); font-size: 12px; font-style: normal; font-weight: 600; }
.guide-tour .ant-tour-description { color: var(--muted-strong); line-height: 1.65; }
.guide-count { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }

.guide-card-wrap .ant-modal { max-width: calc(100vw - 32px); }
.guide-card { display: flex; flex-direction: column; align-items: center; padding: 8px 4px 0; text-align: center; }
.guide-logo { width: 72px; height: 56px; object-fit: contain; }
.guide-card h2 { margin: 10px 0 4px; font-size: 22px; font-weight: 650; }
.guide-lead { margin: 0 0 16px; color: var(--muted-strong); line-height: 1.6; }
.guide-verbs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; margin: 0 0 14px; padding: 0; list-style: none; }
.guide-verbs li { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 12px; border-radius: 12px; text-align: left; background: var(--surface-alt); }
.guide-verb { display: inline-flex; align-items: center; gap: 6px; font-size: 15px; }
.guide-verb .anticon { color: var(--accent-strong); }
.guide-verbs small { color: var(--muted); font-size: 12px; line-height: 1.5; }
.guide-promises { display: grid; gap: 4px; width: 100%; margin: 0 0 18px; padding: 0; list-style: none; color: var(--muted); font-size: 12px; text-align: left; }
.guide-promises li::before { content: '✓'; margin-right: 6px; color: var(--success); }
.guide-actions { display: grid; gap: 8px; width: 100%; }
.guide-foot { margin: 12px 0 0; color: var(--muted); font-size: 12px; }
</style>
