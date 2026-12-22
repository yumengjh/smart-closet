<script setup lang="ts">
// 试穿入口（ToC 改版（二）3.1；试穿与创作合并 server#271）：“做张图”（上身图与创作效果共用一个分步流程，见 TryMaker）
// 与“镜头试穿”（实时试穿的启动页：看今日剩余时长、挑从哪件或哪套开始、看拍摄小贴士，点“打开镜头”才进全屏的 /try-on）。
// 没有实时试穿权限时不显示切换，直接是“做张图”。右上“我的图”（/try/album）收着上身图与作品，有进行中的任务时带小红点。
// 启动动效与取景引导（server#277）：舞台上是呼吸的人形轮廓，选的衣服落到对应部位；“打开镜头”从按钮圆形展开进 /try-on 并直接开预览。
// 精选整套（server 设计 2026-11-22 6.1）：最上面一排管理员挑好的整套，衣柜空着也能先试；选精选和选衣服、搭配互斥。
// 传一张试试（同设计 6.5）：在这里直接把一张衣服图传成临时衣物（只用来试穿，穿戴位置自动），进镜头就是这件。
import MIcon from '../mirror/MIcon.vue'
import PlayFace from '../mirror/PlayFace.vue'
import { mirrorApi } from '../mirror/api'
import type { Play } from '../mirror/plays'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBillingStore } from '../billing/store'
import { useRealtimeOffer } from '../tryon/realtimeOffer'
import TryMaker from '../components/try/TryMaker.vue'
import PageTitle from '../shell/PageTitle.vue'
import OutfitTiles from '../tryon/OutfitTiles.vue'
import { scenePieces } from '../today/deck'
import TryOnQuota from '../tryon/TryOnQuota.vue'
import { refreshTryOnAccess, tryOnAccess } from '../tryon/access'
import { useGuestStore } from '../guest/store'
import { tryOnApi, type Candidate, type Look, type LookCategory } from '../tryon/api'
import type { Outfit } from '../domain/outfit'
import { mediaUrl, thumbUrl } from '../services/urls'
import { liveWorks, refreshWorks } from '../creation/works'
import { useProcessingStore } from '../stores/processing'
import { ALBUM_PATH, FITTING_PATH, TRY_PATH } from '../try/routes'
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
// 直接打开 /fitting 时权限可能还没取到：取完再说能不能用。
const accessChecked = ref(false)
onMounted(() => { void refreshWorks(1); void (guest.active || !tryOnAccess.value ? refreshTryOnAccess() : Promise.resolve()).finally(() => { accessChecked.value = true }) })
// 上身图的进度在整理中心（processing store）里，作品的进度在 works；任一有进行中的就点亮。
const albumBusy = computed(() => liveWorks.value > 0 || processing.entries.some(entry => isPictureEntry(entry) && entry.state === 'processing' && entry.href.startsWith(ALBUM_PATH)))
const route = useRoute(), router = useRouter()
const liveAvailable = computed(() => Boolean(tryOnAccess.value?.enabled))
const mode = computed<'image' | 'live'>(() => route.path === FITTING_PATH ? 'live' : 'image')
const cap = computed(() => mode.value === 'live' ? tryOnAccess.value : null)
const garments = ref<Candidate[]>([]); const outfits = ref<Outfit[]>([]); const loaded = ref(false)
const looks = ref<Look[]>([]); const lookCategories = ref<LookCategory[]>([]); const lookCategory = ref(''); const looksLoading = ref(false)
type PickKind = 'garment' | 'outfit' | 'look' | 'temporary'
// 只有一个选择：选精选会换下衣服或搭配，反过来也一样。
const pick = ref<{ kind: PickKind; id: string } | null>(null)
const loadingChoices = ref(true), moreGarments = ref(false), loadingMore = ref(false), plays = ref<Play[]>([])
let garmentPage = 1
async function loadChoices() {
  if (loaded.value) return
  loaded.value = true
  if (!isGuest.value) void mirrorApi.plays().then(page => { plays.value = page.items ?? [] }).catch(() => { /* 没有玩法时不显示这一排 */ })
  const [g, o, l] = await Promise.allSettled([tryOnApi.garments(1), tryOnApi.outfits(), tryOnApi.looks()])
  garments.value = g.status === 'fulfilled' ? g.value.filter(c => c.ready) : []; moreGarments.value = g.status === 'fulfilled' && g.value.length > 0
  outfits.value = o.status === 'fulfilled' ? o.value.slice(0, 12) : []
  if (l.status === 'fulfilled') { looks.value = l.value.items; lookCategories.value = l.value.categories }
  loadingChoices.value = false
}
watch(() => mode.value === 'live' && liveAvailable.value, on => { if (on) void loadChoices() }, { immediate: true })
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
    uploadError.value = e instanceof Error && e.message ? e.message : '图片没传上去，换一张再试'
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
const tips = computed(() => [setupTip({ device, front: true, portrait: true }, scope.value), '站在光线均匀的地方，背景越简单越好', '取景提示只在你的浏览器里识别，结束后参考图会删除'])
const tab = ref<'garments' | 'outfits' | 'looks'>('garments')
// 衣柜空着时直接看精选。
watch(loadingChoices, busy => { if (!busy && !garments.value.length && looks.value.length && !pick.value) tab.value = 'looks' })
const pickedName = computed(() => pickedGarment.value?.name ?? pickedOutfit.value?.name ?? pickedLook.value?.name ?? (uploading.value ? '正在传这张图' : stageUpload.value ? '刚传的这件' : '还没选衣服'))
function pickFile(event: Event) { const input = event.target as HTMLInputElement, file = input.files?.[0]; input.value = ''; if (file) void uploadOne(file) }
async function loadMore() {
  if (loadingMore.value) return
  loadingMore.value = true
  try {
    const rows = await tryOnApi.garments(garmentPage + 1), known = new Set(garments.value.map(g => g.id))
    garmentPage++; garments.value.push(...rows.filter(g => g.ready && !known.has(g.id))); moreGarments.value = rows.some(g => !known.has(g.id))
  } catch { /* 保留已有的，按钮还在，可以再点 */ } finally { loadingMore.value = false }
}
</script>

<template>
  <div class="try-hub">
    <PageTitle title="试穿" />
    <header class="try-hub-top">
      <nav v-if="liveAvailable || mode === 'live'" class="try-hub-switch" aria-label="试穿方式">
        <RouterLink :to="TRY_PATH" replace>做张图</RouterLink>
        <RouterLink :to="FITTING_PATH" replace>对镜试衣</RouterLink>
      </nav>
      <h2 v-else class="try-hub-only">做张图</h2>
      <RouterLink :to="ALBUM_PATH" class="try-hub-album"><MIcon name="photo" :size="20" />我的图<i v-if="albumBusy" aria-label="有图正在做"></i></RouterLink>
    </header>
    <p v-if="mode === 'live' && !liveAvailable" class="fit-closed" role="status">{{ !accessChecked ? '正在准备对镜试衣' : tryOnAccess ? '对镜试衣暂时没有开放。' : '没有连上，刷新页面再试一次。' }}</p>
    <div v-else-if="mode === 'live'" class="fit">
      <aside class="fit-now" aria-live="polite">
        <div class="fit-photo" :class="{ busy: uploading }">
          <Transition name="fit-swap" mode="out-in">
            <img v-if="pickedGarment" :key="pickedGarment.id" :src="mediaUrl(pickedGarment.imageUrl)" :alt="pickedGarment.name" />
            <OutfitTiles v-else-if="pickedOutfit" :key="pickedOutfit.id" class="fit-tiles" :pieces="scenePieces(pickedOutfit.scene)" :width="480" />
            <img v-else-if="pickedLook" :key="pickedLook.id" class="cover" :src="mediaUrl(pickedLook.imageUrl)" :alt="pickedLook.name" />
            <img v-else-if="stageUpload" :key="stageUpload" :src="stageUpload" alt="刚传的这件" />
            <p v-else>在{{ ' ' }}<b>右边</b>{{ ' ' }}挑一件<br />不挑也能先打开镜头</p>
          </Transition>
        </div>
        <div class="fit-name">
          <strong>{{ pickedName }}</strong>
          <span v-if="(ready || needsPoints) && !isGuest"><template v-if="cap?.tiers && cap.tiers.length > 1">{{ entryTier === 'PREMIUM' ? '高质量' : '标准' }} · </template><TryOnQuota :remaining="remaining" :points="points" :tier-price="price" :needs-points="needsPoints" /></span>
          <span v-else-if="cap && !isGuest">{{ notice }}</span>
        </div>
        <button type="button" class="fit-go" :disabled="!previewOnly && (!ready && (!needsPoints || isNative()))" @click="start"><MIcon name="camera" />{{ previewOnly ? '打开本地预览' : needsPoints && !isNative() ? '充值点数' : '打开镜头' }}</button>
        <ul class="fit-tips"><li v-for="tip in tips" :key="tip">{{ tip }}</li></ul>
        <button v-if="cap?.hasHistory" type="button" class="fit-link" @click="router.push('/try-on?history=1')">看拍过的</button>
      </aside>

      <div class="fit-main">
        <section v-if="plays.length" class="fit-plays">
          <header><h2>百变魔镜</h2><RouterLink to="/mirror">全部 {{ plays.length }} 种玩法</RouterLink></header>
          <div><RouterLink v-for="p in plays" :key="p.id" :to="{ path: '/mirror', query: { play: p.id } }"><i><PlayFace :play="p" thumb /></i><b>{{ p.name }}</b></RouterLink></div>
        </section>

        <section>
          <header><h2>试衣服</h2></header>
          <nav aria-label="衣服来源">
            <button type="button" :aria-pressed="tab === 'garments'" @click="tab = 'garments'">衣柜</button>
            <button v-if="outfits.length" type="button" :aria-pressed="tab === 'outfits'" @click="tab = 'outfits'">搭配</button>
            <button v-if="looks.length || lookCategory" type="button" class="fit-looks-tab" :aria-pressed="tab === 'looks'" @click="tab = 'looks'">精选</button>
          </nav>
          <div v-if="tab === 'looks' && lookOptions.length > 2" class="fit-cats" role="group" aria-label="精选分类"><button v-for="c in lookOptions" :key="c.value" type="button" :aria-pressed="lookCategory === c.value" @click="changeCategory(c.value)">{{ c.label }}</button></div>
          <p v-if="uploadError" class="fit-error" role="alert">{{ uploadError }}</p>
          <div class="fit-grid" :class="tab" :aria-busy="tab === 'looks' && looksLoading">
            <template v-if="tab === 'garments'">
              <div v-if="canUpload" class="fit-upload" :class="{ off: uploading }">
                <label><input type="file" :accept="UPLOAD_ACCEPT" :disabled="uploading" @change="pickFile" /><MIcon name="plus" /><b>{{ uploading ? '正在传' : '传一张衣服图' }}</b></label>
                <label v-if="coarse"><input type="file" accept="image/*" capture="environment" :disabled="uploading" @change="pickFile" /><MIcon name="camera" /><b>拍一张</b></label>
                <small>只用来试，7 天后删除</small>
              </div>
              <button v-if="uploaded" type="button" class="fit-item" :aria-pressed="isPicked('temporary', uploaded.id)" @click="choose('temporary', uploaded.id)"><i><img :src="uploaded.preview" alt="" /></i><b>刚传的</b></button>
              <button v-for="g in garments" :key="g.id" type="button" class="fit-item" :aria-pressed="isPicked('garment', g.id)" @click="choose('garment', g.id)"><i><img v-image-loading :src="thumbUrl(g.imageUrl, 320)" alt="" loading="lazy" /></i><b>{{ g.name }}</b><em v-if="g.wanted">种草</em></button>
            </template>
            <template v-else-if="tab === 'outfits'"><button v-for="o in outfits" :key="o.id" type="button" class="fit-outfit" :aria-pressed="isPicked('outfit', o.id)" @click="choose('outfit', o.id)"><i><OutfitTiles :pieces="scenePieces(o.scene)" /></i><b>{{ o.name }}</b><small>{{ new Set(scenePieces(o.scene).map(p => p.id)).size }} 件</small></button></template>
            <template v-else><button v-for="l in looks" :key="l.id" type="button" class="fit-item look" :aria-pressed="isPicked('look', l.id)" @click="choose('look', l.id)"><i><img v-image-loading :src="mediaUrl(l.thumbUrl)" alt="" loading="lazy" /></i><b>{{ l.name }}</b><em v-if="l.preview">未上架</em></button></template>
          </div>
          <p v-if="tab === 'garments' && loaded && !loadingChoices && !garments.length" class="fit-empty">{{ looks.length ? '衣柜还空着，先去“精选”挑一套试试。' : canUpload ? '衣柜还空着，先传一张衣服图试试。' : '衣柜里还没有能试的衣服，先去添加几件。' }}</p>
          <p v-if="tab === 'looks' && !looks.length && !looksLoading" class="fit-empty">这个分类暂时没有</p>
          <button v-if="tab === 'garments' && moreGarments" type="button" class="fit-more" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '加载中' : '更多衣服' }}</button>
        </section>
      </div>
    </div>
    <TryMaker v-else />
  </div>
</template>

<style scoped>
.try-hub { color: var(--ink); }
.try-hub-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; max-width: 1240px; margin: 8px auto 28px; }
.try-hub-switch { display: flex; align-items: baseline; gap: 28px; }
.try-hub-switch a, .try-hub-only { padding: 0; font: inherit; font-size: 30px; line-height: 1.35; font-weight: 700; color: var(--ink); background: none; border: 0; }
.try-hub-switch a { color: var(--muted); transition: color .15s; }
.try-hub-switch a:hover { color: var(--muted-strong); }
.try-hub-switch a.router-link-exact-active { color: var(--ink); }
.try-hub-album { position: relative; display: flex; flex: none; align-items: center; gap: 8px; height: 44px; padding: 0 16px; font-size: 15px; color: var(--ink); background: var(--surface-alt); border-radius: 14px; }
.try-hub-album:hover { color: var(--ink); }
.try-hub-album i { position: absolute; top: 8px; right: 8px; width: 8px; height: 8px; background: #e5484d; border-radius: 50%; }
@media (max-width: 899px) { .try-hub-top { margin: 0 auto 20px; } .try-hub-switch { gap: 18px; } .try-hub-switch a, .try-hub-only { min-height: 44px; font-size: 23px; } .try-hub-album { padding: 0 12px; font-size: 14px; } }
/* 对镜试衣：左边是要试的这件和唯一的大按钮，右边是玩法和衣服。手机上左边那块变成贴在底部的一条。 */
.fit { display: grid; grid-template-columns: minmax(300px, 400px) minmax(0, 1fr); align-items: start; gap: 48px; max-width: 1240px; margin: 0 auto; color: var(--ink); }
.fit button { padding: 0; font: inherit; color: inherit; background: none; border: 0; }
.fit-now { position: sticky; top: 24px; display: grid; gap: 16px; }
.fit-photo { display: grid; place-items: center; height: min(52dvh, 500px); overflow: hidden; background: #f1f1ef; border-radius: 28px; }
.fit-photo > img { width: 100%; height: 100%; padding: 28px; object-fit: contain; }
.fit-photo > img.cover { padding: 0; object-fit: cover; }
.fit-photo.busy img { opacity: .5; }
.fit-photo p { font-size: 15px; line-height: 1.8; text-align: center; color: #5c5c58; } .fit-photo b { color: #111; }
.fit-swap-enter-active { transition: opacity .25s, transform .35s cubic-bezier(.22, 1, .36, 1); } .fit-swap-leave-active { transition: opacity .1s; } .fit-swap-enter-from { opacity: 0; transform: scale(.94); } .fit-swap-leave-to { opacity: 0; }
.fit-name { min-width: 0; } .fit-name strong { display: block; overflow: hidden; font-size: 24px; line-height: 1.35; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; } .fit-name > span { font-size: 13px; color: var(--muted-strong); }
.fit .fit-go { display: flex; align-items: center; justify-content: center; gap: 10px; height: 58px; font-size: 18px; font-weight: 700; color: #111; background: #ffd84d; border-radius: 18px; transition: transform .12s; }
.fit-go:active { transform: scale(.98); } .fit-go:disabled { opacity: .5; }
.fit-tips { display: grid; gap: 4px; margin: 0; padding: 0; font-size: 13px; line-height: 1.6; color: var(--muted-strong); list-style: none; }
.fit .fit-link { justify-self: start; min-height: 40px; font-size: 14px; text-decoration: underline; text-underline-offset: 4px; }
.fit-main { display: grid; grid-template-columns: minmax(0, 1fr); gap: 36px; }
.fit section > header { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 14px; }
.fit h2 { font-size: 22px; line-height: 1.4; font-weight: 700; } .fit header a { font-size: 14px; color: var(--muted-strong); }
.fit-plays > div { display: flex; gap: 12px; margin: 0 -4px; padding: 4px; overflow-x: auto; scrollbar-width: none; }
.fit-plays > div a { flex: 0 0 96px; font-size: 13px; color: var(--ink); }
.fit-plays i { position: relative; display: block; height: 116px; margin-bottom: 8px; overflow: hidden; border-radius: 18px; }
.fit-plays b { display: block; overflow: hidden; font-weight: 500; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
.fit nav { display: flex; gap: 26px; margin-bottom: 18px; box-shadow: inset 0 -1px var(--line); }
.fit nav button { height: 46px; font-size: 16px; color: var(--muted-strong); border-bottom: 3px solid transparent; }
.fit nav button[aria-pressed='true'] { font-weight: 700; color: var(--ink); border-bottom-color: var(--ink); }
.fit-cats { display: flex; gap: 8px; margin-bottom: 16px; overflow-x: auto; scrollbar-width: none; }
.fit-cats button { flex: none; height: 38px; padding: 0 16px; font-size: 14px; background: var(--surface-alt); border-radius: 12px; }
.fit-cats button[aria-pressed='true'] { color: var(--action-fg); background: var(--ink); }
.fit-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(136px, 1fr)); gap: 20px 14px; }
.fit-grid.outfits { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 18px; }
.fit .fit-outfit { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 12px 8px; min-width: 0; padding: 12px 12px 14px; text-align: left; background: var(--surface); border-radius: 22px; box-shadow: 0 0 0 1px var(--line); transition: box-shadow .15s; }
.fit-outfit:hover { box-shadow: 0 0 0 1px var(--muted); } .fit .fit-outfit[aria-pressed='true'] { box-shadow: 0 0 0 3px var(--ink); }
.fit-outfit i { display: block; grid-column: 1 / -1; aspect-ratio: 1; }
.fit-outfit b { padding-left: 4px; overflow: hidden; font-size: 15px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; } .fit-outfit small { padding-right: 4px; font-size: 13px; color: var(--muted-strong); }
.fit-tiles { padding: 16px; --tile-gap: 10px; --tile-pad: 14px; --tile-bg: #fff; --tile-radius: 18px; }
.fit-item { position: relative; min-width: 0; font-size: 14px; }
.fit-item i { display: block; aspect-ratio: 4 / 5; margin-bottom: 8px; overflow: hidden; background: #f1f1ef; border-radius: 18px; }
.fit-item img { width: 100%; height: 100%; padding: 12px; object-fit: contain; }
.fit-item.look img { padding: 0; object-fit: cover; }
.fit-item b { display: block; overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.fit-item[aria-pressed='true'] i { box-shadow: 0 0 0 3px var(--paper), 0 0 0 6px var(--ink); } .fit-item[aria-pressed='true'] b { font-weight: 700; }
.fit-item em { position: absolute; top: 10px; left: 10px; padding: 2px 8px; font-size: 12px; font-style: normal; color: #111; background: #fff; border-radius: 8px; }
.fit-upload { display: flex; flex-direction: column; gap: 8px; aspect-ratio: 4 / 5; font-size: 14px; text-align: center; }
.fit-upload label { position: relative; display: grid; flex: 1; place-content: center; justify-items: center; gap: 6px; border: 1.5px dashed var(--muted); border-radius: 18px; cursor: pointer; }
.fit-upload label:focus-within { outline: 3px solid var(--focus-ring); outline-offset: 2px; } .fit-upload.off { opacity: .5; }
.fit-upload input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; } .fit-upload b { font-weight: 600; } .fit-upload small { font-size: 12px; color: var(--muted-strong); }
.fit-error { margin-bottom: 14px; padding: 10px 14px; color: #fff; background: #a51d30; border-radius: 12px; }
.fit-closed { max-width: 1240px; margin: 0 auto; padding: 48px 0; font-size: 16px; color: var(--muted-strong); }
.fit-empty { margin-top: 18px; font-size: 14px; color: var(--muted-strong); }
.fit .fit-more { display: block; height: 46px; margin: 24px auto 0; padding: 0 28px; background: var(--surface-alt); border-radius: 14px; }
@media (max-width: 899px) {
  .fit { grid-template-columns: minmax(0, 1fr); gap: 0; padding-bottom: 96px; }
  .fit-main { gap: 28px; }
  .fit-now { position: fixed; top: auto; right: 12px; bottom: calc(var(--dock-space) + 6px); left: 12px; z-index: 20; grid-template-columns: 56px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 10px; background: var(--overlay); border-radius: 22px; box-shadow: 0 0 0 1px var(--line), 0 10px 30px -12px #0005; backdrop-filter: blur(16px); }
  .fit-photo { width: 56px; height: 64px; border-radius: 14px; } .fit-photo > img { padding: 4px; } .fit-tiles { padding: 4px; --tile-gap: 2px; --tile-pad: 1px; --tile-radius: 6px; } .fit-photo p { display: none; }
  .fit-name strong { font-size: 16px; } .fit-name > span { display: block; font-size: 12px; line-height: 1.4; }
  .fit .fit-go { height: 52px; padding: 0 18px; font-size: 16px; border-radius: 16px; } .fit-tips, .fit .fit-link { display: none; }
  .fit-grid.outfits { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; } .fit .fit-outfit { gap: 8px 6px; padding: 8px 8px 10px; border-radius: 18px; --tile-gap: 4px; --tile-pad: 5px; --tile-radius: 10px; } .fit-outfit b { font-size: 14px; }
  .fit-grid:not(.outfits) { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 10px; } .fit-item, .fit-upload { font-size: 13px; } .fit-item img { padding: 8px; } .fit-item i { border-radius: 14px; }
}
@media (prefers-reduced-motion: reduce) { .fit-swap-enter-active, .fit-go { transition: none; } }
</style>
