<script setup lang="ts">
// 游客的试搭页 /start（交互参照首次体验 WelcomePage，但不保存到服务端）：你是 → 喜欢哪种感觉 → 挑几件你有的 → 选场合并出搭配。
// 性别、风格、挑的单品、想穿的搭配都只存在这台设备上；服务端只在“搭出来”时收到当次的单品、场合、风格与性别，算完即丢。
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { App as AntApp } from 'ant-design-vue'
import { ArrowLeftOutlined, CheckOutlined, StarFilled, StarOutlined } from '@ant-design/icons-vue'
import PageTitle from '../shell/PageTitle.vue'
import OutfitCollage from '../today/OutfitCollage.vue'
import { MAX_STYLES, STYLE_DIRECTIONS, rankPresets, toggleStyle, type Sex } from '../onboarding/welcome'
import { PRESET_GROUPS, presetGroup, presetName } from '../services/presetGroups'
import { mediaUrl } from '../services/urls'
import { trackGuest } from '../services/analytics'
import { TODAY_OCCASIONS } from '../today/deck'
import { guestApi } from './api'
import { LOCAL_NOTE } from './reasons'
import { addWant, cacheGet, cachePut, MAX_PICKS, MAX_WANTS, setPick, sameWant, tryCacheKey, withProfile } from './local'
import { MIN_PICKS, presetView, roleOfGroup, tryProblem, tryRequest } from './logic'
import type { GuestOccasion, GuestSex, TryOutfit } from './types'
import { useGuestStore } from './store'

const router = useRouter(); const guest = useGuestStore(); const { message } = AntApp.useApp()
const step = ref(0); const STEPS = 4
const STEP_NAMES = ['sex', 'feel', 'pick', 'result'] as const
const SEXES: { value: Sex; label: string; hint: string }[] = [{ value: 'FEMALE', label: '女生', hint: '搭配里不会出现男款' }, { value: 'MALE', label: '男生', hint: '搭配里不会出现女款' }, { value: '', label: '不想说', hint: '都可能出现' }]
const sex = computed<Sex>(() => guest.data.profile.sex ?? '')
const styles = computed(() => guest.data.profile.styles)
const picks = computed(() => guest.data.picks)
const group = ref('全部')
const occasion = ref<GuestOccasion>(guest.prefs.occasion)
const outfits = ref<TryOutfit[]>([]); const busy = ref(false); const failed = ref('')
const presets = computed(() => (guest.snapshot?.presets ?? []).map(presetView))
const ranked = computed(() => rankPresets(presets.value, sex.value, styles.value))
const groups = computed(() => { const present = new Set(ranked.value.map(p => presetGroup(p))); return ['全部', ...PRESET_GROUPS.filter(g => present.has(g))] })
const shown = computed(() => group.value === '全部' ? ranked.value : ranked.value.filter(p => presetGroup(p) === group.value))
const byId = computed(() => new Map(presets.value.map(p => [p.id, p])))

onMounted(async () => {
  await guest.ensureSnapshot()
  if (!guest.entries.try) void router.replace('/today')
  else trackGuest('try_open', { step: 'sex' })
})
function go(next: number) { step.value = next; trackGuest('try_open', { step: STEP_NAMES[next] }) }
function chooseSex(value: Sex) {
  guest.save(withProfile(guest.data, (value || null) as GuestSex | null, styles.value)); go(1)
}
function pickStyle(s: string) {
  const next = toggleStyle(styles.value, s)
  if (next.length === styles.value.length && !styles.value.includes(s)) { message.info(`最多选 ${MAX_STYLES} 个`); return }
  guest.save(withProfile(guest.data, guest.data.profile.sex, next))
}
function togglePick(id: string) {
  const result = setPick(guest.data, id, !picks.value.includes(id))
  if (result.full) { message.info(`最多挑 ${MAX_PICKS} 件`); return }
  guest.save(result.data); guest.firstSaveTip(t => message.info(t))
}
async function run(next = occasion.value) {
  occasion.value = next; guest.setOccasion(next)
  const snapshot = guest.snapshot?.version
  if (!snapshot) { failed.value = '示例暂时没打开，稍后再试。'; return }
  const body = tryRequest(snapshot, picks.value, next, styles.value, guest.data.profile.sex)
  const key = tryCacheKey(snapshot, body.presetIds, next, body.styles, body.sex)
  const hit = cacheGet(key)
  failed.value = ''
  if (hit) { outfits.value = hit.outfits; return }
  busy.value = true
  try {
    let result
    try { result = await guestApi.tryOn(body) }
    catch (cause) {
      // 快照已换新版本：重新读开关与快照后，用新版本再试一次。
      if ((cause as { status?: number }).status !== 409) throw cause
      await guest.ensureStatus(true); const fresh = await guest.ensureSnapshot()
      if (!fresh) throw cause
      result = await guestApi.tryOn({ ...body, snapshot: fresh.version })
    }
    outfits.value = result.outfits
    cachePut(key, result)
  } catch (cause) {
    outfits.value = []
    const status = (cause as { status?: number }).status
    failed.value = status === 429 || status === 403 ? '访问太频繁，请稍后再试' : status === 503 ? '现在人有点多，请稍后再试' : '没搭出来，请换几件再试。'
  } finally { busy.value = false }
}
async function reveal() { if (tryProblem(picks.value.length)) return; go(3); await run() }
function piecesOf(outfit: TryOutfit) {
  return outfit.items.map(item => byId.value.get(item.presetId)).filter((p): p is NonNullable<ReturnType<typeof byId.value.get>> => Boolean(p)).map(p => ({ id: p.id, role: roleOfGroup(presetGroup(p)), displayUrl: p.thumbUrl }))
}
const wantOf = (outfit: TryOutfit) => ({ kind: 'TRY' as const, occasion: occasion.value, presetIds: outfit.items.map(i => i.presetId) })
const wanted = (outfit: TryOutfit) => guest.data.wants.some(w => sameWant(w, wantOf(outfit)))
function want(outfit: TryOutfit) {
  const result = addWant(guest.data, wantOf(outfit))
  if (result.status === 'full') { message.info(`这台设备上最多存 ${MAX_WANTS} 套，注册后不限`); return }
  if (result.status === 'added') { guest.save(result.data); guest.firstSaveTip(t => message.info(t)) }
  guest.openAuth('WANT', 'card')
}
function back() { if (step.value > 0) step.value-- }
</script>
<template>
  <PageTitle title="用你有的衣服搭一套" />
  <div class="gs">
    <header class="gs-top">
      <a-button v-if="step > 0" type="text" aria-label="上一步" @click="back"><ArrowLeftOutlined /></a-button><span v-else class="gs-icon"></span>
      <div class="gs-bars" aria-hidden="true"><i v-for="n in STEPS" :key="n" :class="{ on: n <= step + 1 }" /></div>
      <a-button type="text" @click="router.push('/today')">先逛逛</a-button>
    </header>
    <p class="gs-local">{{ LOCAL_NOTE }}</p>

    <section v-if="step === 0" class="gs-body">
      <h1>先认识一下：你是？</h1>
      <div class="gs-sexes" role="radiogroup" aria-label="你的性别">
        <a-button v-for="o in SEXES" :key="o.value" class="gs-sex" :class="{ on: sex === o.value && guest.data.updatedAt }" role="radio" :aria-checked="sex === o.value" @click="chooseSex(o.value)"><b>{{ o.label }}</b><small>{{ o.hint }}</small></a-button>
      </div>
    </section>

    <section v-else-if="step === 1" class="gs-body">
      <h1>喜欢哪种感觉？</h1>
      <p class="gs-lead">选 1～3 个，照着这个方向给你搭</p>
      <div class="gs-styles">
        <button v-for="s in STYLE_DIRECTIONS" :key="s" type="button" class="gs-style" :class="{ on: styles.includes(s) }" :aria-pressed="styles.includes(s)" @click="pickStyle(s)"><em>{{ s }}</em><span class="gs-check"><CheckOutlined /></span></button>
      </div>
      <a-button type="primary" size="large" block @click="go(2)">{{ styles.length ? `下一步 · 已选 ${styles.length} 个` : '先不选，下一步' }}</a-button>
    </section>

    <section v-else-if="step === 2" class="gs-body">
      <h1>先挑几件你有的</h1>
      <p class="gs-lead">挑 5 件以上，越多搭得越准</p>
      <div v-if="groups.length > 2" class="gs-groups"><a-button v-for="g in groups" :key="g" class="gs-group" :class="{ on: group === g }" @click="group = g">{{ g }}</a-button></div>
      <a-skeleton v-if="guest.snapshotLoading && !presets.length" active />
      <a-empty v-else-if="!ranked.length" :description="guest.snapshotError || '常见单品暂时没有内容。'" />
      <div v-else class="gs-presets">
        <button v-for="p in shown" :key="p.id" type="button" class="gs-preset" :class="{ on: picks.includes(p.id) }" :aria-pressed="picks.includes(p.id)" @click="togglePick(p.id)">
          <img v-image-loading :src="mediaUrl(p.thumbUrl)" :alt="presetName(p)" loading="lazy" decoding="async" /><span class="gs-check"><CheckOutlined /></span><small>{{ presetName(p) }}</small>
        </button>
      </div>
      <div class="gs-foot"><a-button type="primary" size="large" block :disabled="Boolean(tryProblem(picks.length))" @click="reveal">{{ picks.length >= MIN_PICKS ? `搭出来 · ${picks.length} 件` : `再挑 ${MIN_PICKS - picks.length} 件` }}</a-button></div>
    </section>

    <section v-else class="gs-body">
      <h1>可以这样穿</h1>
      <a-segmented class="gs-occasions" :value="occasion" :options="TODAY_OCCASIONS.map(o => ({ value: o.value, label: o.label }))" block @change="(v: unknown) => run(v as GuestOccasion)" />
      <a-skeleton v-if="busy" active :paragraph="{ rows: 6 }" />
      <a-alert v-else-if="failed" type="info" show-icon :message="failed" />
      <a-empty v-else-if="!outfits.length" description="这几件搭不出这个场合的整套，多挑几件或换个场合试试。" />
      <div v-else class="gs-outfits">
        <article v-for="(o, i) in outfits" :key="i" class="gs-outfit">
          <div class="gs-outfit-art"><OutfitCollage :pieces="piecesOf(o)" title="试搭" :size="480" /></div>
          <footer><small>{{ o.highlights[0] || '' }}</small><a-button shape="circle" :aria-label="wanted(o) ? '已收进想穿' : '收进想穿'" @click="want(o)"><StarFilled v-if="wanted(o)" /><StarOutlined v-else /></a-button></footer>
        </article>
      </div>
    </section>
  </div>
</template>
<style scoped>
.gs { display: flex; flex-direction: column; max-width: 760px; margin: 0 auto; }
.gs-top { display: flex; align-items: center; gap: 10px; height: 44px; }
.gs-icon { flex: none; width: 40px; }
.gs-bars { display: flex; flex: 1; gap: 6px; }
.gs-bars i { flex: 1; height: 4px; border-radius: 2px; background: var(--line); transition: background .3s ease; }
.gs-bars i.on { background: var(--ink); }
.gs-local { margin: 4px 0 0; color: var(--muted-subtle); font-size: 12px; text-align: center; }
.gs-body { display: flex; flex-direction: column; gap: 14px; padding: 14px 0 8px; }
.gs-body h1 { margin: 0; font-size: 26px; font-weight: 700; line-height: 1.25; }
.gs-lead { margin: -8px 0 4px; color: var(--muted); font-size: 15px; }
.gs-sexes { display: grid; gap: 12px; }
.gs-sex.ant-btn { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; height: 72px; padding: 0 20px; border: 0; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); text-align: left; }
.gs-sex.ant-btn b { font-size: 18px; font-weight: 600; }
.gs-sex.ant-btn small { color: var(--muted); font-size: 13px; }
.gs-sex.on.ant-btn { box-shadow: 0 0 0 2px var(--ink); }
.gs-styles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.gs-style { position: relative; display: grid; place-items: center; height: 64px; border: 0; border-radius: 14px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); color: var(--ink); font: inherit; cursor: pointer; }
.gs-style em { font-style: normal; font-size: 15px; font-weight: 600; }
.gs-style.on { box-shadow: 0 0 0 2px var(--ink); }
.gs-check { position: absolute; top: 6px; right: 6px; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; color: transparent; background: var(--surface); box-shadow: 0 0 0 1.5px var(--line); font-size: 11px; }
.on > .gs-check { color: var(--action-fg); background: var(--action-bg); box-shadow: none; }
.gs-groups { display: flex; gap: 8px; margin: 0 -2px; overflow-x: auto; scrollbar-width: none; }
.gs-group.ant-btn { flex: none; height: 32px; padding: 0 14px; border: 0; border-radius: 999px; color: var(--muted-strong); background: var(--surface-alt); }
.gs-group.on.ant-btn { color: var(--action-fg); background: var(--action-bg); }
.gs-presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.gs-preset { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 0; border: 0; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.gs-preset img { width: 100%; aspect-ratio: 3 / 4; padding: 8px; object-fit: contain; border-radius: 12px; background: var(--surface-alt); }
.gs-preset.on img { box-shadow: 0 0 0 2px var(--ink); }
.gs-preset small { overflow: hidden; padding: 0 2px; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.gs-foot { position: sticky; bottom: calc(96px + env(safe-area-inset-bottom)); padding-top: 8px; background: linear-gradient(transparent, var(--paper) 30%); }
.gs-body .ant-btn-lg { height: 50px; }
.gs-occasions { width: 100%; }
.gs-outfits { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.gs-outfit { overflow: hidden; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.gs-outfit-art { aspect-ratio: 1; background: var(--surface-alt); }
.gs-outfit footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; }
.gs-outfit small { overflow: hidden; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
@media (min-width: 768px) { .gs-sexes { grid-template-columns: repeat(3, 1fr); } .gs-styles { grid-template-columns: repeat(4, minmax(0, 1fr)); } .gs-presets { grid-template-columns: repeat(5, minmax(0, 1fr)); } .gs-outfits { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
