<script setup lang="ts">
/** 选玩法：中间一面镜子，左右滑或点下面的小镜子换玩法，整页底色跟着变。 */
import { computed, nextTick, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import PlayFace from './PlayFace.vue'
import { artOf } from './art'
import { neighbor, type Play, type PlayCategory } from './plays'
import { swipeDirection } from '../tryon/stage'

const props = defineProps<{ plays: Play[]; categories: PlayCategory[]; play: Play; note: string; action: string; blocked: boolean }>()
const emit = defineEmits<{ pick: [play: Play]; back: []; shots: []; go: [] }>()
const look = computed(() => artOf(props.play.id))
const strip = ref<HTMLElement>()
let down: { x: number; y: number } | undefined
function move(step: 1 | -1) { const next = neighbor(props.plays, props.play.id, step); if (next) emit('pick', next) }
function release(e: PointerEvent) {
  if (!down) return
  const way = swipeDirection(e.clientX - down.x, e.clientY - down.y); down = undefined
  if (way) move(way === 'left' ? 1 : -1)
}
function toCategory(key: string) { const first = props.plays.find(p => p.category === key); if (first) emit('pick', first) }
watch(() => props.play.id, async () => {
  await nextTick()
  const row = strip.value, on = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
  if (row && on) row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}, { immediate: true })
</script>

<template>
  <div class="hub" :style="{ '--ground': look.ground, '--on': look.ink }">
    <header>
      <button type="button" class="tap" aria-label="返回" @click="emit('back')"><MIcon name="back" /></button>
      <h1>百变魔镜</h1>
      <button type="button" class="tap" aria-label="我拍的" @click="emit('shots')"><MIcon name="photo" /></button>
    </header>
    <nav class="cats" aria-label="玩法分类">
      <button v-for="c in categories" :key="c.key" type="button" :aria-pressed="c.key === play.category" @click="toCategory(c.key)">{{ c.name }}</button>
    </nav>
    <div class="glass-area" @pointerdown="down = { x: $event.clientX, y: $event.clientY }" @pointerup="release" @pointercancel="down = undefined">
      <button type="button" class="tap side" aria-label="上一个玩法" @click="move(-1)"><MIcon name="back" /></button>
      <div class="glass"><div :key="play.id" class="pane"><PlayFace :play="play" /></div><i class="shine" /></div>
      <button type="button" class="tap side" aria-label="下一个玩法" @click="move(1)"><MIcon name="next" /></button>
    </div>
    <div class="words" aria-live="polite"><h2>{{ play.name }}</h2><p>{{ play.hint }}<template v-if="play.preview">（未上架，仅管理员可见）</template></p></div>
    <div ref="strip" class="strip" role="group" aria-label="全部玩法">
      <button v-for="p in plays" :key="p.id" type="button" class="mini" :aria-pressed="p.id === play.id" @click="emit('pick', p)"><i><PlayFace :play="p" thumb /></i><span>{{ p.name }}</span></button>
    </div>
    <div class="foot"><button type="button" class="go" :disabled="blocked" @click="emit('go')"><MIcon name="camera" />{{ action }}</button><p>{{ note }}</p></div>
  </div>
</template>

<style scoped>
.hub { position: absolute; inset: 0; display: grid; grid-template: auto auto minmax(0, 1fr) auto auto auto / minmax(0, 1fr); padding: max(10px, env(safe-area-inset-top)) 0 max(18px, env(safe-area-inset-bottom)); color: var(--on); background: var(--ground); transition: background-color .35s, color .35s; overflow: hidden; }
button { padding: 0; font: inherit; color: inherit; background: none; border: 0; }
button:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
.tap { display: grid; place-items: center; width: 44px; height: 44px; flex: none; }
header { display: flex; align-items: center; justify-content: space-between; padding: 0 12px; }
h1 { font-size: 20px; font-weight: 800; letter-spacing: 0; }
.cats { display: flex; gap: 22px; padding: 0 24px; overflow-x: auto; scrollbar-width: none; }
.cats button { flex: none; height: 44px; font-size: 16px; font-weight: 500; border-bottom: 3px solid transparent; }
.cats button[aria-pressed='true'] { font-weight: 800; border-bottom-color: currentColor; }
.glass-area { display: flex; align-items: center; justify-content: center; min-height: 0; padding: 14px 3px 0; touch-action: pan-y; }
.side { margin: 0 2px; }
.glass { position: relative; flex: 0 1 auto; height: 100%; max-width: calc(100% - 100px); aspect-ratio: 3 / 4.15; padding: 9px; background: #fff; border-radius: 50% 50% 26px 26px / 36% 36% 26px 26px; overflow: hidden; }
.pane { position: absolute; inset: 9px; overflow: hidden; border-radius: 50% 50% 18px 18px / 36% 36% 18px 18px; animation: arrive .45s cubic-bezier(.22, 1, .36, 1); }
.shine { position: absolute; inset: 9px; pointer-events: none; border-radius: inherit; background: linear-gradient(142deg, #fff0 17%, #ffffff52 17% 23%, #fff0 23% 26%, #ffffff52 26% 27.5%, #fff0 27.5%); }
@keyframes arrive { from { transform: scale(1.1) rotate(2deg); } }
.words { padding: 14px 24px 0; text-align: center; }
h2 { font-size: 36px; line-height: 1.15; font-weight: 800; letter-spacing: 0; }
.words p { margin-top: 6px; font-size: 15px; line-height: 1.5; min-height: 1.5em; }
.strip { display: flex; gap: 8px; position: relative; padding: 14px 20px 14px; overflow-x: auto; scrollbar-width: none; }
.cats::-webkit-scrollbar, .strip::-webkit-scrollbar { display: none; }
.mini { flex: none; width: 68px; font-size: 13px; line-height: 1.3; }
.mini i { position: relative; display: block; width: 60px; height: 72px; margin: 0 auto 8px; overflow: hidden; border-radius: 16px; }
.mini span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mini[aria-pressed='true'] { font-weight: 800; }
.mini[aria-pressed='true'] i { box-shadow: 0 0 0 3px var(--ground), 0 0 0 6px var(--on); }
.foot { padding: 0 24px; text-align: center; }
.go { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; max-width: 420px; height: 56px; margin: 0 auto; font-size: 18px; font-weight: 700; color: var(--ground); background: var(--on); border-radius: 16px; transition: transform .12s; }
.go:active { transform: scale(.98); }
.go:disabled { opacity: .5; }
.foot p { margin-top: 8px; font-size: 13px; line-height: 1.5; min-height: 1.5em; }
/* 矮屏（手机横屏、小窗口）和电脑：镜子在左，文字与选择在右。 */
@media (min-width: 900px), (max-height: 560px) and (orientation: landscape) {
  .hub { grid-template: auto auto minmax(0, 1fr) auto auto / minmax(0, 1.05fr) minmax(320px, 1fr); column-gap: 24px; }
  header { grid-column: 1 / -1; padding: 0 20px; }
  .glass-area { grid-area: 2 / 1 / 6 / 2; padding: 8px 12px 20px; }
  .cats { grid-area: 2 / 2; padding: 0 32px 0 0; flex-wrap: wrap; column-gap: 26px; }
  .words { grid-area: 3 / 2; align-self: center; padding: 0 32px 0 0; text-align: left; }
  h2 { font-size: clamp(36px, 5vw, 72px); }
  .words p { font-size: 17px; }
  .strip { grid-area: 4 / 2; flex-wrap: wrap; max-height: 40vh; padding: 8px 32px 20px 8px; overflow: auto; }
  .foot { grid-area: 5 / 2; padding: 0 32px 10px 0; text-align: left; }
  .go { margin: 0; }
}
@media (max-height: 560px) and (orientation: landscape) { .strip { flex-wrap: nowrap; padding-block: 8px; } h2 { font-size: 28px; } }
@media (max-height: 700px) and (orientation: portrait) { h2 { font-size: 28px; } .strip { padding-block: 10px 12px; } .words { padding-top: 10px; } }
@media (prefers-reduced-motion: reduce) { .hub, .go { transition: none; } .pane { animation: none; } }
</style>
