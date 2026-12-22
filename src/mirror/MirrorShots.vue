<script setup lang="ts">
/** 我拍的：镜头里拍下的照片和录像。点开看大图，可以保存或删除。 */
import { computed, onMounted, ref } from 'vue'
import MIcon from './MIcon.vue'
import { mediaUrl, tryOnApi, duration, type Media, type Session } from '../tryon/api'
import { isNative, saveImageWithNotice } from '../services/native'

const props = defineProps<{ fresh: Media[]; startAt?: string }>()
const emit = defineEmits<{ close: []; removed: [id: string] }>()
const box = ref<HTMLDialogElement>(), older = ref<Media[]>([]), page = ref(0), more = ref(true), busy = ref(false), error = ref('')
const open = ref<string | undefined>(props.startAt), sure = ref(false)
const kind = ref<'ALL' | 'PHOTO' | 'VIDEO'>('ALL'), sessions = ref<Session[]>([])
const usable = (m: Media) => m.state === 'READY' || m.state === 'PARTIAL'
const items = computed(() => { const seen = new Set<string>(); return [...props.fresh, ...older.value].filter(m => (kind.value === 'ALL' || m.type === kind.value) && !seen.has(m.id) && seen.add(m.id)) })
const shown = computed(() => items.value.find(m => m.id === open.value))
async function load() {
  if (busy.value || !more.value) return
  busy.value = true; error.value = ''
  try { const result = await tryOnApi.history(page.value + 1); page.value++; older.value.push(...result.media); if (page.value === 1) sessions.value = result.sessions; more.value = result.media.length >= 30 }
  catch (e) { error.value = e instanceof Error ? e.message : '没有加载出来，再试一次。' }
  finally { busy.value = false }
}
async function remove(m: Media) {
  if (!sure.value) { sure.value = true; return }
  busy.value = true; error.value = ''
  try { await tryOnApi.remove(m.id); older.value = older.value.filter(x => x.id !== m.id); emit('removed', m.id); open.value = undefined; sure.value = false }
  catch (e) { error.value = e instanceof Error ? e.message : '没有删掉，再试一次。' }
  finally { busy.value = false }
}
function save(event: MouseEvent, m: Media) {
  if (!isNative()) return
  event.preventDefault()
  void saveImageWithNotice(mediaUrl(m.downloadUrl), `yuda-${m.id.slice(0, 8)}.${m.mimeType.split('/')[1]?.split(';')[0] || 'png'}`, text => { error.value = text })
}
function back() { if (shown.value) { open.value = undefined; sure.value = false } else box.value?.close() }
const day = (at: number) => new Date(at).toLocaleString('zh-CN', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
onMounted(() => { box.value?.showModal(); void load() })
</script>

<template>
  <dialog ref="box" class="shots" aria-label="我拍的" @close="emit('close')" @cancel.prevent="back">
    <header><button type="button" class="tap" :aria-label="shown ? '返回列表' : '关闭'" @click="back"><MIcon :name="shown ? 'back' : 'close'" /></button><h2>{{ shown ? day(shown.createdAtMs) : '我拍的' }}</h2><span class="tap" /></header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-if="shown" class="big">
      <p v-if="!usable(shown)" class="none">{{ shown.state === 'UNRECOVERABLE' ? '这段录像不完整，恢复不了，可以删除。' : '这段录像还在恢复，过一会儿再来看。' }}</p>
      <video v-else-if="shown.type === 'VIDEO'" :src="mediaUrl(shown.url)" controls playsinline autoplay loop />
      <img v-else :src="mediaUrl(shown.url)" alt="拍下的照片" />
      <div class="acts"><a v-if="usable(shown)" :href="mediaUrl(shown.downloadUrl)" download @click="save($event, shown)"><MIcon name="save" />保存</a><button type="button" :class="{ sure }" :disabled="busy" @click="remove(shown)"><MIcon name="trash" />{{ sure ? '再点一次删除' : '删除' }}</button></div>
    </div>
    <div v-else class="list">
      <div class="kinds" role="group" aria-label="筛选"><button v-for="[k, name] in ([['ALL', '全部'], ['PHOTO', '照片'], ['VIDEO', '视频']] as const)" :key="k" type="button" :aria-pressed="kind === k" @click="kind = k">{{ name }}</button></div>
      <div v-if="items.length" class="grid"><button v-for="m in items" :key="m.id" type="button" :aria-label="`${m.type === 'VIDEO' ? '录像' : '照片'}，${day(m.createdAtMs)}`" @click="open = m.id"><span v-if="!usable(m)" class="wait">{{ m.state === 'UNRECOVERABLE' ? '片段不完整，可以删除' : '正在恢复片段' }}</span><video v-else-if="m.type === 'VIDEO'" :src="mediaUrl(m.url)" muted playsinline preload="metadata" /><img v-else :src="mediaUrl(m.url)" alt="" loading="lazy" /><MIcon v-if="m.type === 'VIDEO'" name="video" class="badge" /></button></div>
      <p v-else-if="!busy && !error" class="none">还没有拍过。去照一照，喜欢就拍下来。</p>
      <button v-if="page && more || error" type="button" class="more" :disabled="busy" @click="load">{{ busy ? '加载中' : error ? '重试' : '看更早的' }}</button>
      <details v-if="sessions.length"><summary>用量记录</summary><p v-for="s in sessions" :key="s.id">{{ day(s.createdAtMs) }}，用了 {{ duration(s.userSeconds) }}</p></details>
    </div>
  </dialog>
</template>

<style scoped>
.shots { width: 100%; max-width: none; height: 100%; max-height: none; padding: max(10px, env(safe-area-inset-top)) 0 env(safe-area-inset-bottom); color: #fff; background: #111; border: 0; }
.shots[open] { display: flex; flex-direction: column; }
button, a { padding: 0; font: inherit; color: inherit; background: none; border: 0; }
button:focus-visible, a:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
header { display: flex; align-items: center; justify-content: space-between; padding: 0 12px 8px; }
h2 { font-size: 18px; font-weight: 700; }
.tap { display: grid; place-items: center; width: 44px; height: 44px; }
.list { flex: 1; overflow-y: auto; padding: 4px 12px 24px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; max-width: 1100px; margin: 0 auto; }
.grid button { position: relative; aspect-ratio: 3 / 4; overflow: hidden; background: #242424; border-radius: 12px; }
.grid img, .grid video { display: block; width: 100%; height: 100%; object-fit: cover; }
.kinds { display: flex; justify-content: center; gap: 8px; padding: 0 0 14px; } .kinds button { height: 38px; padding: 0 18px; font-size: 14px; background: #2c2c2c; border-radius: 12px; } .kinds button[aria-pressed='true'] { color: #111; background: #fff; }
.wait { display: grid; place-items: center; height: 100%; padding: 10px; font-size: 13px; color: #c9c9c9; }
details { max-width: 420px; margin: 28px auto 0; font-size: 13px; line-height: 2; color: #c9c9c9; } summary { cursor: pointer; }
.badge { position: absolute; right: 8px; bottom: 8px; padding: 3px; background: #111b; border-radius: 6px; }
.none { padding: 30vh 24px 0; text-align: center; color: #c9c9c9; }
.more { display: block; min-width: 140px; height: 44px; margin: 18px auto 0; background: #2c2c2c; border-radius: 12px; }
.big { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.big > img, .big > video { flex: 1; min-height: 0; width: 100%; object-fit: contain; }
.acts { display: flex; justify-content: center; gap: 12px; padding: 14px 16px 18px; }
.acts > * { display: flex; align-items: center; justify-content: center; gap: 8px; min-width: 132px; height: 48px; padding: 0 16px; font-size: 16px; background: #2c2c2c; border-radius: 14px; }
.acts > a { color: #111; background: #fff; }
.acts .sure { background: #c7253a; }
.error { margin: 0 16px 10px; padding: 10px 14px; background: #7a1a28; border-radius: 12px; }
</style>
