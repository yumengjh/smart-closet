// 游客数据源（设计“第二版：游客直接用原页面”）：没登录且游客体验开启时，services/api.ts 的 request()、
// services/platform.ts 的 platformRequest() 等统一请求入口把请求交到这里，不发出任何正式接口的网络请求。
// 路由表分四类：
//   读（read）      从当前分套的快照数据集回答，形状与正式接口一致；
//   本机写（local） 不需要模型和服务器的操作，存本机（yuda.guest.local.v1），叠加在快照之上，不转到账号；
//   空值（empty）   通知、公告、额度、钱包、任务列表等壳层会读的接口，返回同形状的空结果，不弹注册；
//   拦下（gate）    其余一律抛 GuestGateError，由全局监听弹注册面板；用户主动的操作才弹，后台读取只拦下。
// 纯逻辑，不引入 vue，便于单测。
import { ApiError } from '../domain/apiError.ts'
import { GuestGateError } from './error.ts'
import { guestDataset, guestSnapshot, guestVariantName, notifyGuestGate } from './runtime.ts'
import { putFavorite, putMark, putOutfit, putWear, readLocal, updateLocal, type LocalMark, type LocalVariant, type LocalWear } from './overlay.ts'
import type { GuestReason, SnapshotVariant, WireGarment, WireOutfit, WireRecommendation } from './types.ts'

export type RouteKind = 'read' | 'local' | 'empty' | 'gate'
/** 放行表（为以后开放免费试玩留位置）：某项能力对游客开放时改成 true，对应请求就交回正式接口（服务端另有游客专用接口和按天计次）。这一版全部关闭。 */
export const passThrough: Record<string, boolean> = { render: false, creation: false, 'tryon-live': false, assistant: false, search: false, intake: false, recognize: false }
/** 不带账号的公开接口与账号入口：登录、注册、找回密码、意见反馈、公开公告、帮助文章、游客专用接口，照常访问网络。 */
const PUBLIC_PREFIXES = ['/api/auth/', '/api/feedback', '/api/public/', '/api/health', '/api/announcements/public', '/api/agent/help', '/api/guest/', '/api/app/guest']

type Body = Record<string, unknown>
type Ctx = { method: string; path: string; query: URLSearchParams; params: string[]; body: Body; ds: SnapshotVariant; variant: ReturnType<typeof guestVariantName> }
type Rule = { method: string; re: RegExp; kind: RouteKind; run?: (c: Ctx) => unknown; reason?: GuestReason; feature?: string; open?: boolean; note: string }

/** 拦下：用户主动的操作（open）顺便通知外壳弹注册面板；后台读取只拦下。 */
function gated(reason: GuestReason, open: boolean): GuestGateError {
  const error = new GuestGateError(reason, open)
  if (open) notifyGuestGate(reason)
  return error
}
const clone = <T,>(value: T): T => structuredClone(value)
const notFound = (what: string) => new ApiError(`找不到这${what}。`, 404, 'NOT_FOUND')
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const newId = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`
const arr = (value: unknown): string[] => Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []
const text = (value: unknown): string | null => typeof value === 'string' ? value : null
const eff = (g: WireGarment, key: string): string[] => (g.effective && g.effective[key]) || []

// ───────────────────────── 读：衣物 ─────────────────────────
function garmentsOf(c: Ctx) { return c.ds.garments }
function listGarments(c: Ctx) {
  const q = c.query
  const statuses = (q.get('status') || 'ACTIVE').split(',')
  const word = (q.get('q') || '').trim().toLowerCase()
  const category = q.get('category') || '', color = q.get('color') || '', season = q.get('season') || '', tag = q.get('tag') || ''
  const local = readLocal(c.variant)
  let items = garmentsOf(c).filter(g => statuses.includes(g.status))
  if (category) items = items.filter(g => eff(g, 'category').includes(category))
  if (color) items = items.filter(g => eff(g, 'primaryColor').includes(color) || eff(g, 'secondaryColors').includes(color))
  if (season) items = items.filter(g => eff(g, 'seasons').includes(season))
  if (tag) items = items.filter(g => (local.marks[g.id]?.tags || []).includes(tag))
  if (word) items = items.filter(g => [g.name || '', ...Object.values(g.effective || {}).flat()].join(' ').toLowerCase().includes(word))
  const sort = q.get('sort') || 'updated'
  const cmpText = (a: string, b: string) => a.localeCompare(b, 'zh-CN')
  const by: Record<string, (a: WireGarment, b: WireGarment) => number> = {
    updated: (a, b) => b.updatedAtMs - a.updatedAtMs,
    created: (a, b) => b.createdAtMs - a.createdAtMs,
    created_asc: (a, b) => a.createdAtMs - b.createdAtMs,
    favorite: (a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || b.updatedAtMs - a.updatedAtMs,
    category: (a, b) => cmpText(eff(a, 'category')[0] || '', eff(b, 'category')[0] || ''),
    color: (a, b) => cmpText(eff(a, 'primaryColor')[0] || '', eff(b, 'primaryColor')[0] || ''),
    name: (a, b) => cmpText(a.name || '', b.name || ''),
  }
  items = [...items].sort(by[sort] || by.updated)
  const size = Math.max(1, Math.min(200, Number(q.get('size')) || 20)), page = Math.max(1, Number(q.get('page')) || 1)
  return { items: clone(items.slice((page - 1) * size, page * size)), total: items.length, page, size }
}
function oneGarment(c: Ctx) {
  const found = garmentsOf(c).find(g => g.id === c.params[0])
  if (!found) throw notFound('件衣物')
  return clone(found)
}

// ───────────────────────── 读：推荐 ─────────────────────────
/** 快照里的推荐响应没有 notes（泄漏守护），页面按正式响应读它：补成空数组。 */
const view = (v: WireRecommendation): WireRecommendation => ({ ...clone(v), notes: Array.isArray(v.notes) ? v.notes : [], limits: Array.isArray(v.limits) ? v.limits : [] })
const cursors = new Map<string, number>()
const freshnessOf = () => `${guestSnapshot()?.version ?? ''}:${guestVariantName()}`
function emptyView(occasion: string, reason: string): WireRecommendation {
  return { runId: `t_empty_${occasion}`, intent: { occasion, description: '' }, outfits: [], limits: [], notes: [], emptyReason: reason, hasMore: false, freshness: freshnessOf() }
}
function recommend(c: Ctx) {
  const occasion = text(c.body.occasion) || 'DAILY'
  const set = c.ds.today[occasion as keyof SnapshotVariant['today']]
  if (!set) return emptyView(occasion, '示例里还没有这个场合的搭配，注册后用你自己的衣服搭。')
  cursors.set(set.first.runId, 0)
  return { ...view(set.first), hasMore: set.more.length > 0, freshness: freshnessOf() }
}
function moreOf(c: Ctx) {
  const runId = c.params[0]
  const set = Object.values(c.ds.today).find(item => item && item.first.runId === runId)
  if (!set) return { ...emptyView('DAILY', ''), runId }
  const at = cursors.get(runId) ?? 0
  const next = set.more[at]
  if (!next) return { ...view(set.first), outfits: [], hasMore: false, freshness: freshnessOf() }
  cursors.set(runId, at + 1)
  return { ...view(next), runId, hasMore: at + 1 < set.more.length, freshness: freshnessOf() }
}

// ───────────────────────── 读/本机写：搭配 ─────────────────────────
function outfitsOf(c: Ctx): WireOutfit[] {
  const local = readLocal(c.variant)
  const mine = new Set(local.outfits.map(o => o.id))
  const merged = [...local.outfits, ...c.ds.outfits.filter(o => !mine.has(o.id) && !local.removed.includes(o.id))]
  return merged.map(o => ({ ...clone(o), favorite: local.favorites[o.id] ?? o.favorite ?? false })).sort((a, b) => b.updatedAtMs - a.updatedAtMs)
}
const findOutfit = (c: Ctx, id: string) => outfitsOf(c).find(o => o.id === id)
/** 本机存的搭配没有服务端补的图片信息：按衣物从快照里补回（图片地址、尺寸、版本）。 */
function hydrateScene(c: Ctx, scene: { version?: number; elements?: Record<string, unknown>[] }) {
  const known = new Map<string, Record<string, unknown>>()
  for (const outfit of c.ds.outfits) for (const element of outfit.scene.elements) if (typeof element.garmentId === 'string') known.set(element.garmentId, element)
  const elements = (scene.elements || []).map(element => {
    if (element.kind === 'PERSON_PART') return element
    const garment = garmentsOf(c).find(g => g.id === element.garmentId)
    const sample = known.get(String(element.garmentId))
    const images = Array.isArray(garment?.images) ? garment!.images as { id?: string; width?: number | null; height?: number | null; kind?: string }[] : []
    const picture = images.find(i => i.id === (element.assetId || garment?.displayAssetId)) ?? images[0]
    return {
      ...element,
      assetUrl: (sample?.assetUrl as string) ?? garment?.displayUrl ?? '',
      imageWidth: (sample?.imageWidth as number) ?? picture?.width ?? 1024,
      imageHeight: (sample?.imageHeight as number) ?? picture?.height ?? 1024,
      assetKind: (sample?.assetKind as string) ?? picture?.kind ?? 'STICKER',
      garmentRevision: garment?.revision ?? element.garmentRevision,
      garmentStatus: 'ACTIVE',
    }
  })
  return { version: scene.version ?? 2, elements }
}
function saveOutfit(c: Ctx, existing: WireOutfit | undefined) {
  const scene = c.body.scene as { version?: number; elements?: Record<string, unknown>[] } | undefined
  if (!scene || !Array.isArray(scene.elements)) throw new ApiError('搭配内容不完整。', 400, 'VALIDATION')
  const now = Date.now()
  const saved: WireOutfit = {
    id: existing?.id ?? newId('g_'), name: text(c.body.name) || existing?.name || '我的搭配', revision: (existing?.revision ?? -1) + 1,
    createdAtMs: existing?.createdAtMs ?? now, updatedAtMs: now, scene: hydrateScene(c, scene) as WireOutfit['scene'],
    collectionIds: existing?.collectionIds ?? [], inspirationId: existing?.inspirationId ?? null,
  }
  updateLocal(c.variant, data => putOutfit(data, saved))
  return { ...clone(saved), favorite: existing?.favorite ?? false }
}
function deleteOutfit(c: Ctx) {
  const id = c.params[0]
  updateLocal(c.variant, data => {
    data.outfits = data.outfits.filter(o => o.id !== id)
    delete data.favorites[id]
    if (c.ds.outfits.some(o => o.id === id) && !data.removed.includes(id)) data.removed.push(id)
  })
  return undefined
}

// ───────────────────────── 本机写：标记、穿着、偏好 ─────────────────────────
const emptyMark = (): LocalMark => ({ tags: [], note: null, purchasePriceMinor: null, purchaseCurrency: null, purchaseDate: null, holdStatus: 'NONE', holdUntil: null, updatedAt: 0 })
const holdActive = (m: LocalMark) => m.holdStatus !== 'NONE' && (!m.holdUntil || m.holdUntil >= today())
function wearStats(local: LocalVariant, id: string) {
  const days = local.wears.filter(w => w.garmentIds.includes(id)).map(w => w.wornOn).sort()
  return { count: days.length, last: days[days.length - 1] ?? null }
}
const daysSince = (day: string | null) => day ? Math.max(0, Math.round((new Date(today()).getTime() - new Date(day).getTime()) / 86_400_000)) : null
function markView(c: Ctx, id: string) {
  const local = readLocal(c.variant), mark = local.marks[id] ?? emptyMark(), wear = wearStats(local, id)
  const active = holdActive(mark)
  return { garmentId: id, tags: mark.tags, note: mark.note, purchasePriceMinor: mark.purchasePriceMinor, purchaseCurrency: mark.purchaseCurrency, purchaseDate: mark.purchaseDate, wearCount: wear.count, lastWornOn: wear.last, updatedAt: mark.updatedAt || null, holdStatus: active ? mark.holdStatus : 'NONE', holdUntil: active ? mark.holdUntil : null, holdActive: active }
}
function requireGarment(c: Ctx, id: string) { if (!garmentsOf(c).some(g => g.id === id)) throw notFound('件衣物') }
function saveMark(c: Ctx) {
  const id = c.params[0]; requireGarment(c, id)
  const tags = [...new Set(arr(c.body.tags).map(t => t.trim()).filter(Boolean))].slice(0, 12)
  updateLocal(c.variant, data => {
    const mark = { ...(data.marks[id] ?? emptyMark()) }
    Object.assign(mark, { tags, note: text(c.body.note), purchasePriceMinor: typeof c.body.purchasePriceMinor === 'number' ? c.body.purchasePriceMinor : null, purchaseCurrency: text(c.body.purchaseCurrency), purchaseDate: text(c.body.purchaseDate), updatedAt: Date.now() })
    putMark(data, id, mark)
  })
  return markView(c, id)
}
function saveHold(c: Ctx) {
  const id = c.params[0]; requireGarment(c, id)
  const status = text(c.body.status) || 'NONE'
  let until = text(c.body.until)
  if (!until && status === 'LAUNDRY') { const d = new Date(Date.now() + 3 * 86_400_000); until = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  updateLocal(c.variant, data => putMark(data, id, { ...(data.marks[id] ?? emptyMark()), holdStatus: status, holdUntil: status === 'NONE' ? null : until, updatedAt: Date.now() }))
  return markView(c, id)
}
function allTags(c: Ctx) {
  const counts = new Map<string, number>()
  const ids = new Set(garmentsOf(c).map(g => g.id))
  for (const [id, mark] of Object.entries(readLocal(c.variant).marks)) if (ids.has(id)) for (const tag of mark.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return { items: [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN')) }
}
function marksBatch(c: Ctx) {
  const ids = (c.query.get('ids') || '').split(',').filter(Boolean).slice(0, 200)
  return { items: ids.map(id => { const m = markView(c, id); return { garmentId: id, tags: m.tags, holdStatus: m.holdStatus } }) }
}

function wearGarment(c: Ctx, id: string) {
  const g = garmentsOf(c).find(x => x.id === id)
  if (!g) return { id, status: 'GONE' }
  return { id, status: 'ACTIVE', name: g.name ?? null, displayUrl: g.displayUrl, role: typeof g.role === 'string' ? g.role : undefined, category: eff(g, 'category'), color: eff(g, 'primaryColor')[0] ?? null }
}
function wearView(c: Ctx, w: LocalWear) {
  const outfit = w.outfitId ? findOutfit(c, w.outfitId) : undefined
  return { id: w.id, wornOn: w.wornOn, garments: w.garmentIds.map(id => wearGarment(c, id)), outfit: outfit ? { id: outfit.id, name: outfit.name } : null, occasion: w.occasion, note: w.note, source: w.source, createdAtMs: w.createdAtMs, updatedAtMs: w.updatedAtMs }
}
function createWear(c: Ctx) {
  const outfitId = text(c.body.outfitId)
  let garmentIds = arr(c.body.garmentIds)
  if (!garmentIds.length && outfitId) garmentIds = [...new Set((findOutfit(c, outfitId)?.scene.elements ?? []).map(e => e.garmentId).filter((x): x is string => typeof x === 'string'))]
  if (!garmentIds.length) throw new ApiError('先选几件衣服。', 400, 'VALIDATION')
  const now = Date.now()
  const wear: LocalWear = { id: newId('w_'), wornOn: text(c.body.wornOn) || today(), garmentIds, outfitId, note: text(c.body.note), occasion: text(c.body.occasion), source: text(c.body.source) || (outfitId ? 'OUTFIT' : c.body.recommendationLogId ? 'TODAY' : 'MANUAL'), createdAtMs: now, updatedAtMs: now }
  updateLocal(c.variant, data => putWear(data, wear))
  return { id: wear.id, wornOn: wear.wornOn, garmentIds }
}
function listWears(c: Ctx) {
  const from = c.query.get('from') || '', to = c.query.get('to') || '9999-12-31'
  return readLocal(c.variant).wears.filter(w => w.wornOn >= from && w.wornOn <= to).sort((a, b) => b.wornOn.localeCompare(a.wornOn) || b.createdAtMs - a.createdAtMs).map(w => wearView(c, w))
}
function patchWear(c: Ctx) {
  const id = c.params[0]
  const found = readLocal(c.variant).wears.find(w => w.id === id)
  if (!found) throw notFound('条记录')
  const next: LocalWear = { ...found, garmentIds: Array.isArray(c.body.garmentIds) ? arr(c.body.garmentIds) : found.garmentIds, wornOn: text(c.body.wornOn) || found.wornOn, note: 'note' in c.body ? text(c.body.note) : found.note, occasion: 'occasion' in c.body ? text(c.body.occasion) : found.occasion, updatedAtMs: Date.now() }
  updateLocal(c.variant, data => putWear(data, next))
  return wearView(c, next)
}
function removeWear(c: Ctx) { updateLocal(c.variant, data => { data.wears = data.wears.filter(w => w.id !== c.params[0]) }); return undefined }
function wearSummary(c: Ctx) { const s = wearStats(readLocal(c.variant), c.params[0]); return { garmentId: c.params[0], count: s.count, lastWornOn: s.last, daysSince: daysSince(s.last) } }
function outfitWear(c: Ctx) {
  const out: Record<string, string> = {}
  for (const w of readLocal(c.variant).wears) if (w.outfitId && (!out[w.outfitId] || out[w.outfitId] < w.wornOn)) out[w.outfitId] = w.wornOn
  return out
}

const DEFAULT_LABEL = '种草'
function preferences(c: Ctx) {
  const p = readLocal(c.variant).prefs
  const label = typeof p.wantedLabel === 'string' && p.wantedLabel ? p.wantedLabel : DEFAULT_LABEL
  const startPage = typeof p.startPage === 'string' ? p.startPage : 'today'
  return { wantedLabel: label, defaultWantedLabel: DEFAULT_LABEL, customized: label !== DEFAULT_LABEL, startPage, lastPage: startPage === 'last' && typeof p.lastPage === 'string' ? p.lastPage : null, wardrobeLayout: p.wardrobeLayout === 'grid' ? 'grid' : 'rack', wardrobeView: p.wardrobeView ?? null }
}
function savePreferences(c: Ctx) {
  updateLocal(c.variant, data => {
    for (const key of ['wantedLabel', 'startPage', 'lastPage', 'wardrobeLayout', 'wardrobeView']) if (key in c.body) data.prefs[key] = c.body[key] === '' ? null : c.body[key]
  })
  return preferences(c)
}

// ───────────────────────── 读：快照里的整份响应 ─────────────────────────
function snapshotResponse(c: Ctx, fallback: unknown) {
  const full = c.path + (c.query.size ? `?${c.query}` : '')
  const hit = c.ds.responses[full] ?? c.ds.responses[c.path]
  return hit === undefined ? clone(fallback) : clone(hit)
}
const emptyCreations = (c: Ctx) => {
  const page = Math.max(1, Number(c.query.get('page')) || 1), size = Number(c.query.get('size')) || 12
  const exact = c.ds.responses[c.path + (c.query.size ? `?${c.query}` : '')] as { total?: number } | undefined
  if (exact) return clone(exact)
  const first = c.ds.responses[`${c.path}?page=1&size=${size}`] as { total?: number } | undefined
  return { items: [], total: first?.total ?? 0, page, size }
}
const liveCapabilities = () => ({ enabled: true, ready: true, reason: '', quota: { limit: 0, used: 0, reserved: 0, remaining: 0 }, limits: { dailySeconds: 0, sessionSeconds: 0, startupSeconds: 0, firstFrameSeconds: 0, queueSeconds: 0, offerSeconds: 0, recordingSeconds: 0, recordingBytes: 0, storageBytes: 0 }, hasHistory: false })

const NONE = () => ({})
const rules: Rule[] = []
const add = (method: string, re: RegExp, kind: RouteKind, note: string, extra: Partial<Rule> & { run?: Rule['run'] } = {}) => rules.push({ method, re, kind, note, ...extra })
const seg = '([^/?]+)'

// 读
add('GET', /^\/api\/closet\/garments$/, 'read', '衣柜列表：在快照衣物上筛选、排序、分页', { run: listGarments })
add('GET', /^\/api\/closet\/metadata-options$/, 'read', '衣柜筛选项（快照 responses）', { run: c => snapshotResponse(c, {}) })
add('GET', /^\/api\/recognition\/schema$/, 'read', '衣物字段表（快照 responses）', { run: c => snapshotResponse(c, { fields: [] }) })
add('GET', /^\/api\/person-stickers$/, 'read', '画板里的人物目录（快照 responses）', { run: c => snapshotResponse(c, { sets: [] }) })
add('GET', /^\/api\/outfits$/, 'read', '搭配列表：快照搭配叠加本机改动', { run: c => outfitsOf(c) })
add('GET', new RegExp(`^/api/outfits/${seg}$`), 'read', '搭配详情', { run: c => { const o = findOutfit(c, c.params[0]); if (!o) throw notFound('套搭配'); return o } })
add('POST', /^\/api\/recommendations$/, 'read', '今天：按场合取快照里预先算好的首批推荐', { run: recommend })
add('GET', new RegExp(`^/api/recommendations/${seg}/more$`), 'read', '今天：依次返回后续批次，用完 hasMore=false', { run: moreOf })
add('GET', /^\/api\/recommendations\/freshness$/, 'read', '推荐输入指纹 = 快照版本:分套', { run: () => ({ freshness: freshnessOf() }) })
add('GET', /^\/api\/ootd\/jobs$/, 'read', '我的图：上身图（快照 responses，没有则空）', { run: c => snapshotResponse(c, []) })
add('GET', /^\/api\/creations\/jobs$/, 'read', '我的图：作品分页（快照 responses，后续页为空）', { run: emptyCreations })
add('GET', /^\/api\/me\/image-render-jobs$/, 'read', '进行中与历史生图任务（快照 responses，同上身图）', { run: c => snapshotResponse(c, []) })
add('GET', /^\/api\/me\/person-baselines$/, 'read', '形象列表（快照 responses，没有则空）', { run: c => snapshotResponse(c, []) })
add('GET', /^\/api\/tryon\/looks$/, 'read', '镜头试穿的精选整套（快照 responses）', { run: c => snapshotResponse(c, { categories: [], items: [], total: 0 }) })
add('GET', /^\/api\/tryon\/capabilities$/, 'read', '镜头试穿能力：显示入口，点相机时拦成注册', { run: liveCapabilities })

// 本机写（含对应的读）
add('POST', /^\/api\/outfits$/, 'local', '存搭配', { run: c => saveOutfit(c, undefined) })
add('PUT', new RegExp(`^/api/outfits/${seg}$`), 'local', '改搭配', { run: c => { const o = findOutfit(c, c.params[0]); if (!o) throw notFound('套搭配'); return saveOutfit(c, o) } })
add('DELETE', new RegExp(`^/api/outfits/${seg}$`), 'local', '删搭配', { run: deleteOutfit })
add('PATCH', new RegExp(`^/api/outfits/${seg}/favorite$`), 'local', '搭配“想穿”', { run: c => { const id = c.params[0]; if (!findOutfit(c, id)) throw notFound('套搭配'); const on = c.body.favorite === true; updateLocal(c.variant, d => putFavorite(d, id, on)); return { id, favorite: on } } })
add('GET', new RegExp(`^/api/garments/${seg}/mark$`), 'local', '衣物标记（读）', { run: c => { requireGarment(c, c.params[0]); return markView(c, c.params[0]) } })
add('PUT', new RegExp(`^/api/garments/${seg}/mark$`), 'local', '衣物标签、备注、购入信息', { run: saveMark })
add('PUT', new RegExp(`^/api/garments/${seg}/hold$`), 'local', '衣物临时状态（在洗、送修…）', { run: saveHold })
add('GET', /^\/api\/garments\/marks$/, 'local', '批量读标记与临时状态', { run: marksBatch })
add('GET', /^\/api\/garments\/tags$/, 'local', '标签清单', { run: allTags })
add('GET', /^\/api\/wear-logs$/, 'local', '穿着记录（读）', { run: listWears })
add('POST', /^\/api\/wear-logs$/, 'local', '记“今天穿了”', { run: createWear })
add('PATCH', new RegExp(`^/api/wear-logs/${seg}$`), 'local', '改穿着记录', { run: patchWear })
add('DELETE', new RegExp(`^/api/wear-logs/${seg}$`), 'local', '删穿着记录', { run: removeWear })
add('GET', /^\/api\/wear-logs\/outfits$/, 'local', '各搭配最近穿的日期', { run: outfitWear })
add('GET', new RegExp(`^/api/wear-logs/garments/${seg}$`), 'local', '某件衣物的穿着次数', { run: wearSummary })
add('GET', /^\/api\/closet\/preferences$/, 'local', '衣柜偏好（读）', { run: preferences })
add('PUT', /^\/api\/closet\/preferences$/, 'local', '衣柜排列、视图、种草叫法等偏好', { run: savePreferences })

// 空值：壳层与各页面会读的接口
const empty = (method: string, re: RegExp, value: unknown, note: string) => add(method, re, 'empty', note, { run: () => clone(value) })
empty('GET', /^\/api\/notifications$/, { items: [], unread: 0 }, '通知')
empty('GET', /^\/api\/announcements\/[^/]+$/, { items: [] }, '公告（登录后才有）')
empty('POST', /^\/api\/announcements\/events$/, {}, '公告回执')
empty('GET', /^\/api\/me\/quota$/, { limit: 0, used: 0, resetAt: new Date(0).toISOString() }, '次数')
empty('GET', /^\/api\/me\/model-tiers$/, { render: { enabled: false, selected: 'STANDARD', degradeEnabled: false, tiers: [] }, realtime: { enabled: false, selected: 'STANDARD', degradeEnabled: false, tiers: [] } }, '档位')
empty('GET', /^\/api\/billing\/(wallet|quote|products|orders)$/, {}, '钱包、报价、商品、订单')
empty('GET', /^\/api\/closet\/tasks$/, [], '整理任务')
empty('GET', /^\/api\/closet\/batches$/, [], '批量整理')
empty('GET', /^\/api\/closet\/trash$/, { retentionDays: 30, autoPurge: true, total: 0, items: [] }, '回收站')
empty('GET', /^\/api\/processing\/tasks$/, { items: [] }, '执行任务')
empty('GET', /^\/api\/processing\/capabilities$/, { quickIntake: false }, '快速入柜能力')
empty('GET', /^\/api\/garments\/needs-review$/, { items: [] }, '待确认')
empty('GET', /^\/api\/garments\/picture-checks$/, { items: [] }, '图片检查')
empty('GET', /^\/api\/garments\/duplicates$/, { items: [] }, '重复的衣服')
empty('GET', /^\/api\/garments\/duplicate-scan$/, { scan: null }, '重复扫描')
empty('GET', /^\/api\/garments\/batch-recognize$/, [], '批量识图记录')
empty('GET', new RegExp(`^/api/garments/${seg}/similar$`), { items: [], ready: { text: false, image: false } }, '相似衣物')
empty('GET', new RegExp(`^/api/garments/${seg}/processing-status$`), { steps: [] }, '衣物处理进度')
empty('GET', /^\/api\/render-capabilities$/, [], '生图能力')
empty('GET', /^\/api\/me\/reference-photos$/, [], '参考照片')
empty('GET', /^\/api\/me\/wearer-profile$/, { revision: 0, sex: null, heightCm: null, weightKg: null, bodyShape: null, measurements: {}, preferences: {}, defaultBaselineId: null }, '个人资料')
empty('GET', /^\/api\/ootd\/poses$/, { presets: [], mine: [], extractionsToday: 0, dailyExtractions: 0 }, '姿势目录')
empty('GET', /^\/api\/creations\/catalog$/, { enabled: false, templates: [] }, '创作效果')
empty('GET', /^\/api\/inspirations$/, { items: [], nextCursor: null, total: 0, max: 0 }, '穿搭收藏（展柜不展示）')
empty('GET', /^\/api\/inspirations\/capabilities$/, { replica: false }, '穿搭收藏能力')
empty('GET', /^\/api\/collections$/, { items: [], max: 0 }, '合集')
empty('GET', /^\/api\/recommendations\/activities$/, { enabled: false, occasions: {} }, '活动标签')
empty('POST', /^\/api\/recommendations\/events$/, {}, '推荐弱信号（游客不记）')
empty('GET', /^\/api\/app\/analytics$/, { enabled: false }, '行为分析开关（游客用自己的埋点）')
empty('POST', /^\/api\/timings$/, {}, '耗时上报')
empty('GET', /^\/api\/eta$/, {}, '预计耗时')
empty('POST', /^\/api\/outfit-reviews$/, { items: [], slots: [], blockers: [], warnings: [], fingerprint: 'guest', ruleVersion: 'guest', parts: [], asks: [] }, '穿前检查（选衣服时自动请求，游客给空结果）')

// 拦下：入口照常显示，点了弹注册面板
const gate = (method: string, re: RegExp, reason: GuestReason, note: string, feature?: string, open = true) => add(method, re, 'gate', note, { reason, feature, open })
gate('POST', /^\/api\/garments\/search$/, 'SEARCH', '以图搜衣', 'search')
gate('GET', /^\/api\/garments\/search$/, 'SEARCH', '在衣柜里找（语义搜索）', 'search')
gate('POST', /^\/api\/(closet\/garments|closet\/quick-intakes|closet\/batches)(\/.*)?$/, 'ADD', '加衣服、快速入柜、批量整理', 'intake')
gate('POST', new RegExp(`^/api/garments/(batch-recognize|${seg}/recognize)$`), 'ADD', '识图', 'recognize')
gate('POST', new RegExp(`^/api/workflows(/.*)?$`), 'ADD', '整理任务', 'recognize')
gate('GET', /^\/api\/presets(\/.*)?$/, 'ADD', '常见单品（注册后加入衣柜）', 'intake')
gate('POST', /^\/api\/presets(\/.*)?$/, 'ADD', '加入常见单品', 'intake')
gate('POST', /^\/api\/inspirations(\/.*)?$/, 'ADD', '存穿搭图', 'intake')
gate('PUT', /^\/api\/(closet|garments)\/.*$/, 'SAVE', '改衣物资料')
gate('PATCH', /^\/api\/garments\/.*$/, 'SAVE', '改衣物资料')
gate('DELETE', /^\/api\/(closet|garments)\/.*$/, 'SAVE', '删衣物')
gate('POST', /^\/api\/closet\/trash\/purge$/, 'SAVE', '彻底删除')
gate('GET', new RegExp(`^/api/recommendations/${seg}/outfits/${seg}/swap$`), 'SWAP', '换一件')
gate('GET', new RegExp(`^/api/recommendations/${seg}/explain$`), 'EXPLAIN', '为什么这样搭')
gate('POST', new RegExp(`^/api/recommendations/${seg}/outfits$`), 'SWAP', '把换好的一套收下')
gate('POST', /^\/api\/recommendations\/(evaluate|logs\/.*)$/, 'SAVE', '评分、推荐反馈')
gate('PATCH', /^\/api\/style-profile$/, 'TASTE', '风格画像设置')
gate('PUT', /^\/api\/me\/.*$/, 'TASTE', '个人资料')
gate('POST', /^\/api\/me\/.*$/, 'RENDER', '形象与参考照片')
gate('POST', /^\/api\/(ootd|creations)\/.*$/, 'RENDER', '做张图', 'render')
gate('PUT', /^\/api\/ootd\/.*$/, 'RENDER', '做张图', 'render')
gate('DELETE', /^\/api\/(ootd|creations|me)\/.*$/, 'RENDER', '删除图', 'render')
gate('PATCH', /^\/api\/(ootd|me)\/.*$/, 'RENDER', '改图', 'render')
gate('POST', /^\/api\/wear-details\/.*$/, 'RENDER', '穿法建议（选衣服时自动请求，只拦下、不弹）', 'render', false)
gate('POST', /^\/api\/tryon\/.*$/, 'LIVE', '镜头试穿', 'tryon-live')
gate('PUT', /^\/api\/tryon\/.*$/, 'LIVE', '镜头试穿', 'tryon-live')
gate('DELETE', /^\/api\/tryon\/.*$/, 'LIVE', '镜头试穿', 'tryon-live')
for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) gate(method, /^\/api\/agent\/.*$/, 'ASSISTANT', '问鱼搭', 'assistant')
gate('GET', /^\/api\/agent\/(?!help).*$/, 'ASSISTANT', '问鱼搭', 'assistant')
gate('POST', /^\/api\/billing\/.*$/, 'SAVE', '购买与兑换')
gate('POST', /^\/api\/collections(\/.*)?$/, 'SAVE', '合集')
gate('PUT', /^\/api\/collections(\/.*)?$/, 'SAVE', '合集')
gate('PATCH', /^\/api\/collections(\/.*)?$/, 'SAVE', '合集')
gate('DELETE', /^\/api\/collections(\/.*)?$/, 'SAVE', '合集')

// 衣物详情放在所有 /api/garments/<固定词> 之后登记，避免把 search、marks、tags 等当成衣物 id。
add('GET', new RegExp(`^/api/garments/${seg}$`), 'read', '衣物详情', { run: oneGarment })

/** 路由表（说明与单测用）。 */
export const routeTable = () => rules.map(r => ({ method: r.method, pattern: r.re.source, kind: r.kind, note: r.note, reason: r.reason ?? null, feature: r.feature ?? null }))

function parseBody(body: unknown): Body {
  if (typeof body === 'string') { try { const value = JSON.parse(body); return value && typeof value === 'object' ? value as Body : {} } catch { return {} } }
  if (body && typeof body === 'object' && !(typeof FormData !== 'undefined' && body instanceof FormData)) return body as Body
  return {}
}
const isPublic = (path: string) => PUBLIC_PREFIXES.some(prefix => path.startsWith(prefix))

export type GuestInit = { method?: string; body?: unknown }
/** 游客数据源是否处理这个请求：公开接口与已放行的试玩能力返回 false，交回网络。 */
export function guestIntercepts(path: string, method = 'GET'): boolean {
  const url = new URL(path, 'http://guest.local'), upper = method.toUpperCase()
  if (isPublic(url.pathname)) return false
  const rule = rules.find(r => r.method === upper && r.re.test(url.pathname))
  return !(rule?.feature && passThrough[rule.feature])
}
/** 回答一个请求。用 guestIntercepts 先判断；不处理的请求不要交给它。 */
export async function guestRequest<T = unknown>(path: string, init: GuestInit = {}): Promise<T> {
  const url = new URL(path, 'http://guest.local'), method = (init.method || 'GET').toUpperCase()
  const ds = guestDataset()
  if (!ds) throw gated('ME', false)
  for (const rule of rules) {
    if (rule.method !== method) continue
    const match = rule.re.exec(url.pathname)
    if (!match) continue
    if (rule.kind === 'gate') throw gated(rule.reason ?? 'ME', rule.open ?? true)
    const ctx: Ctx = { method, path: url.pathname, query: url.searchParams, params: match.slice(1).map(decodeURIComponent), body: parseBody(init.body), ds, variant: guestVariantName() }
    return (rule.run ? rule.run(ctx) : NONE()) as T
  }
  // 没登记的请求：写操作按“保存”拦下并弹面板；读取只拦下、不弹（页面后台读的接口不该打断游客）。
  throw gated('SAVE', method !== 'GET')
}
