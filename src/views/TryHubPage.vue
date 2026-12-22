<script setup lang="ts">
// 试穿入口（ToC 改版（二）3.1；试穿与创作合并 server#271）：“做张图”（上身图与创作效果共用一个分步流程，见 TryMaker）
// 与“镜头试穿”（实时试穿的启动页：看今日剩余时长、挑从哪件或哪套开始、看拍摄小贴士，点“打开镜头”才进全屏的 /try-on）。
// 没有实时试穿权限时不显示切换，直接是“做张图”。右上“我的图”（/try/album）收着上身图与作品，有进行中的任务时带小红点。
// 启动动效与取景引导（server#277）：舞台上是呼吸的人形轮廓，选的衣服落到对应部位；“打开镜头”从按钮圆形展开进 /try-on 并直接开预览。
// 精选整套（server 设计 2026-11-22 6.1）：最上面一排管理员挑好的整套，衣柜空着也能先试；选精选和选衣服、搭配互斥。
// 传一张试试（同设计 6.5）：在这里直接把一张衣服图传成临时衣物（只用来试穿，穿戴位置自动），进镜头就是这件。
import MIcon from '../mirror/MIcon.vue'
import { artOf } from '../mirror/art'
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PictureOutlined } from '@ant-design/icons-vue'
import { useBillingStore } from '../billing/store'
import { useRealtimeOffer } from '../tryon/realtimeOffer'
import TryMaker from '../components/try/TryMaker.vue'
import PageTitle from '../shell/PageTitle.vue'
import OutfitCollage from '../today/OutfitCollage.vue'
import { scenePieces } from '../today/deck'
import TryOnQuota from '../tryon/TryOnQuota.vue'
import { refreshTryOnAccess, tryOnAccess } from '../tryon/access'
import { useGuestStore } from '../guest/store'
import { tryOnApi, type Candidate, type Look, type LookCategory } from '../tryon/api'
import type { Outfit } from '../domain/outfit'
import { mediaUrl, thumbUrl } from '../services/urls'
import { liveWorks, refreshWorks } from '../creation/works'
import { useProcessingStore } from '../stores/processing'
import { ALBUM_PATH } from '../try/routes'
import { isPictureEntry } from '../domain/waiting'
import { revealNavigate } from '../shell/revealNavigate'
import { partsFor, scopeOf, setupTip, type Device, type Scope } from '../tryon/guide'
import { lookRole } from '../tryon/context'
import { handOffTemporary, type TemporaryUpload } from '../tryon/selection'
import { shrinkImage } from '../tryon/shrink'
import { CAMERA_LAYOUT_QUERY } from '../tryon/stage'
import { isNative } from '../services/native'

const billing = useBillingStore(), processing = useProcessingStore()
// 游客（没登录）：镜头试穿入口照常显示，“打开镜头”弹注册面板；不能传图（传图要账号）。
const guest = useGuestStore()
const isGuest = computed(() => guest.active)
onMounted(() => { void refreshWorks(1); if (guest.active) void refreshTryOnAccess() })
// 上身图的进度在整理中心（processing store）里，作品的进度在 works；任一有进行中的就点亮。
const albumBusy = computed(() => liveWorks.value > 0 || processing.entries.some(entry => isPictureEntry(entry) && entry.state === 'processing' && entry.href.startsWith(ALBUM_PATH)))
const route = useRoute(), router = useRouter()
const liveAvailable = computed(() => Boolean(tryOnAccess.value?.enabled))
const mode = computed<'image' | 'live'>({
  get: () => liveAvailable.value && route.query.mode === 'live' ? 'live' : 'image',
  set: value => { void router.replace({ query: { ...route.query, mode: value === 'live' ? 'live' : undefined } }) },
})
const cap = computed(() => mode.value === 'live' ? tryOnAccess.value : null)
const garments = ref<Candidate[]>([]); const outfits = ref<Outfit[]>([]); const loaded = ref(false)
const looks = ref<Look[]>([]); const lookCategories = ref<LookCategory[]>([]); const lookCategory = ref(''); const looksLoading = ref(false)
type PickKind = 'garment' | 'outfit' | 'look' | 'temporary'
// 只有一个选择：选精选会换下衣服或搭配，反过来也一样。
const pick = ref<{ kind: PickKind; id: string } | null>(null)
async function loadChoices() {
  if (loaded.value) return
  loaded.value = true
  const [g, o, l] = await Promise.allSettled([tryOnApi.garments(1), tryOnApi.outfits(), tryOnApi.looks()])
  garments.value = g.status === 'fulfilled' ? g.value.filter(c => c.ready).slice(0, 24) : []
  outfits.value = o.status === 'fulfilled' ? o.value.slice(0, 12) : []
  if (l.status === 'fulfilled') { looks.value = l.value.items; lookCategories.value = l.value.categories }
}
watch(mode, value => { if (value === 'live') void loadChoices() }, { immediate: true })
/** 切分类时按分类重新取；已选的那套不在新分类里也保留选择。 */
let lookRequest = 0
async function changeCategory(value: string | number) {
  lookCategory.value = String(value)
  const request = ++lookRequest; looksLoading.value = true
  try { const page = await tryOnApi.looks({ category: lookCategory.value || undefined }); if (request === lookRequest) looks.value = page.items }
  catch { /* 保留上一次的列表 */ }
  finally { if (request === lookRequest) looksLoading.value = false }
}
const lookOptions = computed(() => [{ value: '', label: '全部' }, ...lookCategories.value.map(c => ({ value: c.key, label: c.name }))])
const pickedLookCache = ref<Look | null>(null)
function choose(kind: PickKind, id: string) {
  pick.value = pick.value?.kind === kind && pick.value.id === id ? null : { kind, id }
  pickedLookCache.value = pick.value?.kind === 'look' ? looks.value.find(l => l.id === id) ?? null : null
}
const isPicked = (kind: PickKind, id: string) => pick.value?.kind === kind && pick.value.id === id
// 传一张试试：先用本地预览立刻落到舞台上，传好后才算选中；同一时间只传一张。
const UPLOAD_ACCEPT = 'image/png,image/jpeg,image/heic,image/heif,image/webp'
const uploaded = ref<(TemporaryUpload & { preview: string }) | null>(null), uploading = ref(false), uploadPreview = ref(''), uploadError = ref('')
const canUpload = computed(() => Boolean(cap.value?.enabled) && !isGuest.value)
function dropPreview(url: string) { if (url && url !== uploaded.value?.preview) URL.revokeObjectURL(url) }
async function uploadOne(file: File) {
  if (uploading.value) return
  uploading.value = true; uploadError.value = ''; dropPreview(uploadPreview.value); uploadPreview.value = URL.createObjectURL(file)
  try {
    const item = await tryOnApi.upload((await shrinkImage(file)).file)
    if (uploaded.value) URL.revokeObjectURL(uploaded.value.preview)
    uploaded.value = { ...item, preview: uploadPreview.value }; uploadPreview.value = ''
    pick.value = { kind: 'temporary', id: item.id }; pickedLookCache.value = null
  } catch (e) {
    dropPreview(uploadPreview.value); uploadPreview.value = ''
    uploadError.value = (e instanceof Error && e.message ? e.message : '图片没传上去，换一张再试')
  } finally { uploading.value = false }
}
// 试穿页用服务端的图片地址，本地预览离开就可以释放。
onBeforeUnmount(() => { if (uploadPreview.value) URL.revokeObjectURL(uploadPreview.value); if (uploaded.value) URL.revokeObjectURL(uploaded.value.preview) })
const entryTier = computed(() => {
  const tiers = cap.value?.tiers || [], selected = tiers.find(item => item.tier === cap.value?.selectedTier)
  return (selected?.available ? selected : tiers.find(item => item.available) ?? selected)?.tier ?? 'STANDARD'
})
const { ready, remaining, points, price, notice, needsPoints } = useRealtimeOffer(cap, entryTier)
const previewOnly = computed(() => !ready.value && cap.value?.tiers?.length === 1)
/** 从按钮圆形展开进试穿页，并带上 open=1：试穿页直接打开本地预览（免费、不计时）。 */
function start(event: MouseEvent) {
  if (isGuest.value) { guest.openAuth('LIVE', 'card'); return }
  if (needsPoints.value && !previewOnly.value) { if (!isNative()) billing.purchase = 'tryon'; return }
  if (pick.value?.kind === 'temporary' && uploaded.value) handOffTemporary({ id: uploaded.value.id, imageUrl: uploaded.value.imageUrl, expiresAtMs: uploaded.value.expiresAtMs })
  const query = new URLSearchParams({ open: '1', ...(pick.value ? { [pick.value.kind]: pick.value.id } : {}) })
  const box = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect()
  const origin = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2, from: Math.min(box.width, box.height) / 2 } : { x: innerWidth / 2, y: innerHeight / 2, from: 0 }
  void revealNavigate(router, `/try-on?${query}`, origin)
}
const pickedGarment = computed(() => pick.value?.kind === 'garment' ? garments.value.find(g => g.id === pick.value!.id) : undefined)
const pickedOutfit = computed(() => pick.value?.kind === 'outfit' ? outfits.value.find(o => o.id === pick.value!.id) : undefined)
const pickedLook = computed(() => pick.value?.kind === 'look' ? pickedLookCache.value ?? undefined : undefined)
/** 舞台上的临时衣物：传的过程中先显示本地预览。 */
const stageUpload = computed(() => uploadPreview.value || (pick.value?.kind === 'temporary' ? uploaded.value?.preview : '') || '')
// 拍摄小贴士按设备和所选衣物生成：手机前摄拍全身要靠墙放稳、后退两三步；电脑离屏幕两米左右。
const coarse = window.matchMedia('(pointer: coarse)').matches, narrowScreen = window.matchMedia(CAMERA_LAYOUT_QUERY).matches
const device: Device = coarse ? (narrowScreen ? 'phone' : 'tablet') : 'desktop'
const scope = computed<Scope>(() => pickedGarment.value ? scopeOf(partsFor([pickedGarment.value.wearingRole])) : pickedLook.value ? scopeOf(partsFor([lookRole(pickedLook.value.coverage)])) : 'full')
const tab = ref<'garments' | 'outfits' | 'looks'>('garments')
// 衣柜空着时直接看精选，不让第一眼是空杆子。
watch([garments, looks], () => { if (loaded.value && !garments.value.length && looks.value.length && !pick.value) tab.value = 'looks' })
const pickedName = computed(() => pickedGarment.value?.name ?? pickedOutfit.value?.name ?? pickedLook.value?.name ?? (uploading.value ? '正在传这张图' : stageUpload.value ? '刚传的这件' : '挑一件，照照看'))
function pickFile(event: Event) { const input = event.target as HTMLInputElement, file = input.files?.[0]; input.value = ''; if (file) { tab.value = 'garments'; void uploadOne(file) } }
/** 衣架 */
const FitHook = () => h('svg', { class: 'fit-hook', viewBox: '0 0 86 44', 'aria-hidden': 'true' }, [h('path', { d: 'M36 10c0-9 13-8 11 0-2 5-8 4-8 10L8 40H78L43 20', fill: 'none', stroke: '#3b3b3b', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })])
// 百变魔镜入口的插画：双马尾那一张。
const mirrorArt = artOf('00000000-0000-4000-8000-000000010305').svg
</script>

<template>
  <div class="try-hub">
    <PageTitle v-if="mode === 'image'" title="试穿" />
    <RouterLink v-if="cap?.enabled" class="try-mirror" to="/mirror">
      <span class="try-mirror-glass"><svg aria-hidden="true" viewBox="0 0 300 400" preserveAspectRatio="xMidYMax slice" v-html="mirrorArt" /></span>
      <span class="try-mirror-copy"><strong>百变魔镜</strong><span>换发型、换场景，照一下就变</span></span>
      <MIcon name="next" />
    </RouterLink>
    <div class="try-hub-top">
      <a-segmented v-if="liveAvailable" v-model:value="mode" block class="try-hub-switch" :options="[{ value: 'image', label: '做张图' }, { value: 'live', label: '对镜试衣' }]" aria-label="试穿方式" />
      <a-badge :dot="albumBusy" :offset="[-4, 4]" class="try-hub-album"><a-button @click="router.push(ALBUM_PATH)"><PictureOutlined /> 我的图</a-button></a-badge>
    </div>
    <div v-if="mode === 'live'" class="fit">
      <PageTitle title="对镜试衣" />
      <section class="fit-room">
        <svg class="fit-floor" aria-hidden="true" viewBox="0 0 390 90" preserveAspectRatio="none"><path fill="#fff" d="M0 0H390V90H0Z" /><g fill="#161214"><path d="M60 0H105L78 40H20ZM150 0H195V40H136ZM240 0H285L312 40H254ZM330 0H375L430 40H370ZM-30 0H15L-40 40H-90Z" /><path d="M78 40H136L112 90H36ZM195 40H254L278 90H195ZM312 40H370L440 90H360ZM-40 40H20L-40 90H-100Z" /></g></svg>
        <svg v-for="side in ['left', 'right']" :key="side" class="fit-curtain" :class="side" aria-hidden="true" viewBox="0 0 100 400" preserveAspectRatio="none"><path fill="#d7263d" d="M0 0H100C96 90 78 170 44 232C40 244 44 252 52 262C62 300 66 350 64 400H0Z" /><path fill="none" stroke="#a8182c" stroke-width="5" d="M26 0C26 100 22 170 14 234M56 0C54 90 44 170 26 236M82 0C78 80 62 160 36 232M16 262C22 310 22 360 20 400M34 262C44 310 46 360 44 400" /><path fill="#f2b441" d="M0 232C18 238 36 236 50 228L54 256C36 264 16 264 0 260Z" /></svg>
        <div class="fit-mirror"><div class="fit-glass">
          <Transition name="fit-hang" mode="out-in">
            <span v-if="pickedGarment" :key="pickedGarment.id" class="fit-worn"><img :src="mediaUrl(pickedGarment.imageUrl)" :alt="pickedGarment.name" /></span>
            <span v-else-if="pickedOutfit" :key="pickedOutfit.id" class="fit-worn"><OutfitCollage :pieces="scenePieces(pickedOutfit.scene)" :title="pickedOutfit.name" :size="480" /></span>
            <span v-else-if="pickedLook" :key="pickedLook.id" class="fit-worn cover"><img :src="mediaUrl(pickedLook.imageUrl)" :alt="pickedLook.name" /></span>
            <span v-else-if="stageUpload" :key="stageUpload" class="fit-worn" :class="{ busy: uploading }"><img :src="stageUpload" alt="刚传的这件" /></span>
            <svg v-else class="fit-worn you" aria-hidden="true" viewBox="0 0 100 200"><circle cx="50" cy="24" r="14" /><path d="M41 42Q50 47 59 42L74 49Q82 52 83 60L88 104Q88 110 83 110L78 110L73 70L70 200H30L27 70L22 110L17 110Q12 110 12 104L17 60Q18 52 26 49Z" /></svg>
          </Transition>
          <i class="fit-shine" aria-hidden="true" />
        </div></div>
      </section>

      <div class="fit-side">
        <h2 aria-live="polite">{{ pickedName }}</h2>
        <nav aria-label="衣服来源">
          <button type="button" :aria-pressed="tab === 'garments'" @click="tab = 'garments'">衣柜</button>
          <button v-if="outfits.length" type="button" :aria-pressed="tab === 'outfits'" @click="tab = 'outfits'">搭配</button>
          <button v-if="looks.length || lookCategory" type="button" class="fit-looks-tab" :aria-pressed="tab === 'looks'" @click="tab = 'looks'">精选</button>
          <label v-if="canUpload" class="fit-upload" :class="{ off: uploading }"><input type="file" :accept="UPLOAD_ACCEPT" :disabled="uploading" aria-label="传一张衣服图" @change="pickFile" /><MIcon name="plus" :size="20" />{{ uploading ? '正在传' : '传一张' }}</label>
          <label v-if="canUpload && coarse" class="fit-upload shoot" :class="{ off: uploading }"><input type="file" accept="image/*" capture="environment" :disabled="uploading" aria-label="拍一张衣服图" @change="pickFile" /><MIcon name="camera" :size="20" />拍一张</label>
        </nav>
        <p v-if="uploadError" class="fit-error" role="alert">{{ uploadError }}</p>

        <div v-if="tab === 'looks'" class="fit-cats" role="group" aria-label="精选分类"><button v-for="c in lookOptions" :key="c.value" type="button" :aria-pressed="lookCategory === c.value" @click="changeCategory(c.value)">{{ c.label }}</button></div>
        <div class="fit-rail" :class="tab" role="group" :aria-label="tab === 'looks' ? '精选整套' : tab === 'outfits' ? '搭配' : '衣服'" :aria-busy="tab === 'looks' && looksLoading">
          <template v-if="tab === 'garments'">
            <button v-if="uploaded" type="button" class="fit-hanger" :aria-pressed="isPicked('temporary', uploaded.id)" @click="choose('temporary', uploaded.id)"><FitHook /><span><img :src="uploaded.preview" alt="" /></span><b>刚传的</b></button>
            <button v-for="g in garments" :key="g.id" type="button" class="fit-hanger" :aria-pressed="isPicked('garment', g.id)" @click="choose('garment', g.id)"><FitHook /><span><img v-image-loading :src="thumbUrl(g.imageUrl, 160)" alt="" loading="lazy" /></span><b>{{ g.name }}</b><em v-if="g.wanted">种草</em></button>
            <p v-if="loaded && !garments.length && !uploaded" class="fit-empty">{{ looks.length ? '衣柜还空着，先去“精选”挑一套，或传一张衣服图。' : canUpload ? '衣柜还空着，先传一张衣服图试试。' : '衣柜里还没有能试的衣服，先去添加几件。' }}</p>
          </template>
          <template v-else-if="tab === 'outfits'"><button v-for="o in outfits" :key="o.id" type="button" class="fit-hanger" :aria-pressed="isPicked('outfit', o.id)" @click="choose('outfit', o.id)"><FitHook /><span><OutfitCollage :pieces="scenePieces(o.scene)" :title="o.name" :size="240" /></span><b>{{ o.name }}</b></button></template>
          <template v-else><button v-for="l in looks" :key="l.id" type="button" class="fit-look" :aria-pressed="isPicked('look', l.id)" @click="choose('look', l.id)"><span><img v-image-loading :src="mediaUrl(l.thumbUrl)" alt="" loading="lazy" /></span><b>{{ l.name }}</b><em v-if="l.preview">未上架</em></button><p v-if="!looks.length && !looksLoading" class="fit-empty">这个分类暂时没有</p></template>
        </div>

        <div class="fit-foot">
          <button type="button" class="fit-go" :disabled="!previewOnly && (!ready && (!needsPoints || isNative()))" @click="start"><MIcon name="camera" />{{ previewOnly ? '打开本地预览' : needsPoints && !isNative() ? '充值点数' : `${pick ? '穿上看看' : '打开镜头'}${price ? ` · ${price}` : ''}` }}</button>
          <p v-if="(ready || needsPoints) && !isGuest"><template v-if="cap?.tiers && cap.tiers.length > 1">{{ entryTier === 'PREMIUM' ? '高质量' : '标准' }} · </template><TryOnQuota :remaining="remaining" :points="points" :tier-price="price" :needs-points="needsPoints" /></p>
          <p v-else-if="cap && !isGuest">{{ notice }}</p>
          <p>{{ setupTip({ device, front: true, portrait: true }, scope) }}</p>
          <button v-if="cap?.hasHistory" type="button" class="fit-history" @click="router.push('/try-on?history=1')">看拍过的</button>
        </div>
      </div>
    </div>
    <TryMaker v-else />
  </div>
</template>

<style scoped>
.try-mirror { display: flex; align-items: center; gap: 16px; max-width: 1080px; height: 92px; margin: 0 auto 16px; padding: 0 18px; overflow: hidden; color: #2a0a18; background: #ff9ec2; border-radius: 20px; }
.try-mirror:hover { color: #2a0a18; }
.try-mirror-glass { align-self: flex-end; flex: none; width: 66px; height: 80px; padding: 4px 4px 0; overflow: hidden; background: #fff; border-radius: 33px 33px 0 0; }
.try-mirror-glass svg { display: block; width: 100%; height: 100%; border-radius: 29px 29px 0 0; }
.try-mirror-copy { display: grid; flex: 1; min-width: 0; font-size: 14px; }
.try-mirror-copy strong { font-size: 20px; line-height: 1.4; font-weight: 800; }
.try-hub-top { display: flex; align-items: center; justify-content: flex-end; gap: 12px; max-width: 1080px; margin: 0 auto 16px; }
.try-hub-switch { flex: 1; max-width: 360px; margin-right: auto; }
.try-hub-album { flex: none; }
/* 对镜试衣：红帘子、拱形黑框镜子、衣服挂在横杆上。固定浅色，深色主题下也是一间亮着灯的试衣间。 */
.fit { max-width: 1080px; margin: 0 auto; overflow: hidden; color: #161214; background: #fff; border-radius: 24px; }
.fit button { padding: 0; font: inherit; color: inherit; background: none; border: 0; }
.fit button:focus-visible, .fit-upload:focus-within { outline: 3px solid #161214; outline-offset: -3px; }
.fit-room { position: relative; height: clamp(280px, 46dvh, 460px); overflow: hidden; background: #ffd9d2; }
.fit-floor { position: absolute; left: 0; bottom: 0; width: 100%; height: 76px; }
.fit-curtain { position: absolute; top: 0; width: 27%; max-width: 170px; height: 100%; }
.fit-curtain.left { left: 0; } .fit-curtain.right { right: 0; transform: scaleX(-1); }
.fit-mirror { position: absolute; top: 16px; bottom: 22px; left: 50%; aspect-ratio: 226 / 330; max-width: 62%; padding: 8px; background: #161214; border-radius: 50% 50% 14px 14px / 34% 34% 14px 14px; transform: translateX(-50%); }
.fit-glass { position: relative; width: 100%; height: 100%; overflow: hidden; background: #e9f1f4; border-radius: 50% 50% 8px 8px / 34% 34% 8px 8px; }
.fit-shine { position: absolute; inset: 0; background: linear-gradient(142deg, #fff0 22%, #ffffff80 22% 30%, #fff0 30% 34%, #ffffff80 34% 36%, #fff0 36%); pointer-events: none; }
.fit-worn { position: absolute; inset: 15% 12% 6%; display: grid; place-items: center; transform-origin: 50% -20%; }
.fit-worn img, .fit-worn :deep(canvas) { width: 100%; height: 100%; min-height: 0; object-fit: contain; }
.fit-worn.cover { inset: 0; } .fit-worn.cover img { object-fit: cover; }
.fit-worn.busy { opacity: .5; }
.fit-worn.you { inset: 12% 12% 0; width: 76%; height: 88%; fill: #c4d4da; }
.fit-hang-enter-active { animation: fit-swing .8s ease-out; } .fit-hang-leave-active { transition: opacity .1s; } .fit-hang-leave-to { opacity: 0; }
@keyframes fit-swing { 0% { transform: rotate(9deg); } 35% { transform: rotate(-6deg); } 65% { transform: rotate(3deg); } }
.fit-side { min-width: 0; padding-bottom: 20px; }
.fit h2 { padding: 14px 20px 0; overflow: hidden; font-size: 26px; line-height: 1.25; font-weight: 800; letter-spacing: 0; text-overflow: ellipsis; white-space: nowrap; }
.fit nav { display: flex; align-items: center; gap: 20px; padding: 0 20px; overflow-x: auto; scrollbar-width: none; }
.fit nav button { flex: none; height: 44px; font-size: 16px; color: #6b5d62; border-bottom: 3px solid transparent; }
.fit nav button[aria-pressed='true'] { font-weight: 800; color: #161214; border-bottom-color: #d7263d; }
.fit-upload { position: relative; display: flex; flex: none; align-items: center; gap: 6px; height: 44px; margin-left: auto; font-size: 16px; font-weight: 600; cursor: pointer; }
.fit-upload.shoot { margin-left: 0; } .fit-upload.off { opacity: .5; }
.fit-upload input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.fit-error { margin: 8px 20px; padding: 10px 14px; color: #fff; background: #a51d30; border-radius: 12px; }
.fit-cats { display: flex; gap: 8px; padding: 10px 20px 0; overflow-x: auto; scrollbar-width: none; }
.fit-cats button { flex: none; height: 36px; padding: 0 14px; font-size: 14px; background: #f3efec; border-radius: 10px; }
.fit-cats button[aria-pressed='true'] { color: #fff; background: #161214; }
.fit-rail { position: relative; display: flex; align-items: flex-start; gap: 8px; min-height: 172px; margin-top: 12px; padding: 0 20px 6px; overflow-x: auto; scrollbar-width: none; }
.fit-rail:not(.looks) { background: linear-gradient(#161214, #161214) 0 8px / 100% 6px no-repeat; }
.fit-rail::-webkit-scrollbar, .fit nav::-webkit-scrollbar, .fit-cats::-webkit-scrollbar { display: none; }
.fit-hanger { position: relative; flex: none; width: 88px; font-size: 13px; transform-origin: 50% 8px; transition: transform .25s; }
.fit-hook { display: block; width: 86px; height: 44px; margin: 0 auto; }
.fit-hanger > span { display: grid; place-items: center; height: 96px; margin-top: -8px; }
.fit-hanger img, .fit-hanger :deep(canvas) { max-width: 100%; height: 96px; object-fit: contain; }
.fit-hanger b, .fit-look b { display: block; margin-top: 4px; overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
.fit-hanger[aria-pressed='true'] { transform: rotate(-5deg) scale(1.06); }
.fit-hanger[aria-pressed='true'] b, .fit-look[aria-pressed='true'] b { font-weight: 800; }
.fit-rail em { position: absolute; top: 40px; right: 2px; padding: 1px 6px; font-size: 12px; font-style: normal; color: #fff; background: #d7263d; border-radius: 6px; }
.fit-look { position: relative; flex: none; width: 108px; font-size: 13px; }
.fit-look span { display: block; height: 144px; margin: 3px; overflow: hidden; background: #f3efec; border-radius: 12px; }
.fit-look img { width: 100%; height: 100%; object-fit: cover; }
.fit-look[aria-pressed='true'] span { box-shadow: 0 0 0 3px #161214; }
.fit-look em { top: 10px; right: 10px; }
.fit-empty { padding: 44px 0 0; font-size: 15px; color: #6b5d62; }
.fit-foot { padding: 12px 20px 0; text-align: center; }
.fit-foot p { margin-top: 8px; font-size: 13px; line-height: 1.5; color: #6b5d62; }
.fit .fit-go { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; height: 56px; font-size: 18px; font-weight: 700; color: #fff; background: #161214; border-radius: 16px; transition: transform .12s; }
.fit-go:active { transform: scale(.98); } .fit-go:disabled { opacity: .45; }
.fit .fit-history { height: 44px; padding: 0 12px; font-size: 14px; text-decoration: underline; text-underline-offset: 4px; }
@media (min-width: 900px) {
  .fit { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .fit-room { height: auto; min-height: 560px; }
  .fit-side { display: flex; flex-direction: column; justify-content: center; padding: 28px 8px; }
  .fit h2 { font-size: 34px; }
  .fit-rail { flex-wrap: wrap; row-gap: 14px; max-height: 340px; overflow: auto; }
  .fit-rail:not(.looks) { background-size: 100% 6px; }
}
@media (prefers-reduced-motion: reduce) { .fit-hang-enter-active { animation: none; } .fit-hanger, .fit-go { transition: none; } }
</style>
