import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { guestIntercepts, guestRequest, passThrough, routeTable } from '../src/guest/backend.ts'
import { GUEST_SIGN_UP, GuestGateError, GuestLimitError } from '../src/guest/error.ts'
import { useStorage, LOCAL_KEY, PREFS_KEY } from '../src/guest/local.ts'
import { clearLocal, countLocal, MAX_LOCAL_ITEMS, MAX_LOCAL_OUTFITS, readLocal } from '../src/guest/overlay.ts'
import { bumpGuestEpoch, guestActive, onGuestGate, setGuestRuntime } from '../src/guest/runtime.ts'
import type { GuestSnapshot, GuestVariant } from '../src/guest/types.ts'

const snapshot = JSON.parse(readFileSync(new URL('../src/guest/__fixtures__/snapshot-v2.json', import.meta.url), 'utf8')) as GuestSnapshot
const fake = () => { const map = new Map<string, string>(); return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) }, removeItem: (k: string) => { map.delete(k) } } }
let store = fake()
const use = (variant: GuestVariant = 'FEMALE') => setGuestRuntime({ active: true, snapshot, variant })
beforeEach(() => { store = fake(); useStorage(store); use(); onGuestGate(null) })

const get = <T = any>(path: string) => guestRequest<T>(path)
const send = <T = any>(method: string, path: string, body?: unknown) => guestRequest<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })
const gated = (promise: Promise<unknown>, reason?: string) => assert.rejects(promise, (e: unknown) => e instanceof GuestGateError && e.code === GUEST_SIGN_UP && e.status === 401 && (!reason || e.reason === reason))

test('游客数据源只在没登录、开启、快照已加载时生效', () => {
  setGuestRuntime({ active: false, snapshot, variant: 'FEMALE' }); assert.equal(guestActive(), false)
  setGuestRuntime({ active: true, snapshot: null, variant: null }); assert.equal(guestActive(), false)
  use(); assert.equal(guestActive(), true)
  assert.equal(typeof bumpGuestEpoch(), 'number')
})

test('读：衣柜列表筛选、排序、分页，形状同正式响应', async () => {
  const all = await get('/api/closet/garments?status=ACTIVE&q=&category=&color=&season=&page=1&size=4&sort=updated&view=card')
  assert.deepEqual(Object.keys(all).sort(), ['items', 'page', 'size', 'total']); assert.equal(all.total, 6); assert.equal(all.items.length, 4); assert.equal(all.size, 4)
  assert.deepEqual(all.items.map((g: any) => g.name).slice(0, 2), ['小白鞋', '风衣'])
  assert.equal((await get('/api/closet/garments?page=2&size=4')).items.length, 2)
  assert.deepEqual((await get('/api/closet/garments?category=衬衫')).items.map((g: any) => g.name), ['蓝衬衫'])
  assert.deepEqual((await get('/api/closet/garments?color=炭灰')).items.map((g: any) => g.name), ['半身裙'])
  assert.equal((await get('/api/closet/garments?season=夏季')).total, 1)
  assert.deepEqual((await get('/api/closet/garments?q=牛仔')).items.map((g: any) => g.name), ['牛仔裤'])
  assert.equal((await get('/api/closet/garments?status=DRAFT')).total, 0); assert.equal((await get('/api/closet/garments?status=ACTIVE,WANTED')).total, 6)
  assert.equal((await get('/api/closet/garments?sort=favorite')).items[0].name, '奶油针织衫')
  assert.equal((await get('/api/closet/garments?sort=created_asc')).items[0].name, '奶油针织衫')
  assert.equal((await get('/api/closet/garments?sort=name&size=100')).total, 6)
  // 读出来的是副本：改了不影响快照
  all.items[0].name = '被改了'; assert.equal((await get('/api/closet/garments?size=1')).items[0].name, '小白鞋')
})

test('读：衣物详情、搭配、整份响应；找不到是 404 而不是拦下', async () => {
  assert.equal((await get('/api/garments/g_00000001')).name, '奶油针织衫')
  await assert.rejects(get('/api/garments/nope'), (e: any) => e.status === 404 && e.code !== GUEST_SIGN_UP)
  assert.equal((await get('/api/outfits')).length, 2); assert.equal((await get('/api/outfits/o_00000001')).name, '通勤针织配牛仔')
  assert.deepEqual((await get('/api/outfits')).map((o: any) => o.id), ['o_00000002', 'o_00000001'])
  assert.equal((await get('/api/closet/metadata-options')).category.length, 3)
  assert.equal((await get('/api/recognition/schema')).fields.length, 1); assert.deepEqual(await get('/api/person-stickers'), { sets: [] })
  assert.equal((await get('/api/ootd/jobs')).length, 1); assert.equal((await get('/api/tryon/looks')).items.length, 1)
  assert.equal((await get('/api/creations/jobs?page=1&size=12')).total, 3)
  const page2 = await get('/api/creations/jobs?page=2&size=12'); assert.deepEqual([page2.items.length, page2.total, page2.page], [0, 3, 2])
  assert.deepEqual(await get('/api/me/person-baselines'), [])
})

test('读：今天按场合取预先算好的首批，后续批次依次返回，用完 hasMore=false', async () => {
  const first = await send('POST', '/api/recommendations', { occasion: 'DAILY', count: 5, requiredGarmentIds: [], temperatureC: 3 })
  assert.equal(first.runId, 't_daily'); assert.deepEqual(first.notes, []); assert.equal(first.outfits.length, 2); assert.equal(first.hasMore, true)
  const more1 = await get('/api/recommendations/t_daily/more?count=4'); assert.deepEqual(more1.outfits.map((o: any) => o.key), ['k3']); assert.equal(more1.hasMore, true)
  const more2 = await get('/api/recommendations/t_daily/more?count=4'); assert.deepEqual(more2.outfits.map((o: any) => o.key), ['k4']); assert.equal(more2.hasMore, false)
  const done = await get('/api/recommendations/t_daily/more?count=4'); assert.deepEqual([done.outfits.length, done.hasMore], [0, false])
  // 重新要首批会从头再来
  await send('POST', '/api/recommendations', { occasion: 'DAILY' }); assert.deepEqual((await get('/api/recommendations/t_daily/more')).outfits.map((o: any) => o.key), ['k3'])
  const commute = await send('POST', '/api/recommendations', { occasion: 'COMMUTE' }); assert.equal(commute.hasMore, false); assert.equal(commute.outfits.length, 1)
  const none = await send('POST', '/api/recommendations', { occasion: 'SPORT' }); assert.deepEqual([none.outfits.length, none.hasMore], [0, false]); assert.ok(none.emptyReason)
  const f = await get('/api/recommendations/freshness'); assert.equal(f.freshness, '0123456789abcdef:FEMALE')
  use('MALE'); assert.equal((await get('/api/recommendations/freshness')).freshness, '0123456789abcdef:MALE')
  assert.equal((await send('POST', '/api/recommendations', { occasion: 'DAILY' })).outfits[0].key, 'm1'); assert.equal((await get('/api/closet/garments')).total, 2)
})

test('本机写：存搭配、改搭配、删搭配、想穿，叠加在快照之上并存进 yuda.guest.local.v1', async () => {
  const scene = { version: 2, elements: [{ elementId: 'x', kind: 'GARMENT', garmentId: 'g_00000002', assetId: 'a_00000002', role: 'TOP', x: 1, y: 2, width: 3, height: 4, rotation: 0, zIndex: 0, garmentLabel: 'l', cropX: 0, cropY: 0, cropWidth: 1, cropHeight: 1 }] }
  const created = await send('POST', '/api/outfits', { name: '我的新搭配', revision: null, scene })
  assert.match(created.id, /^g_/); assert.equal(created.revision, 0); assert.equal(created.scene.elements[0].assetUrl, '/api/guest/media/v/g-00000002-m.webp'); assert.equal(created.scene.elements[0].imageWidth, 800)
  assert.equal((await get('/api/outfits')).length, 3); assert.equal((await get('/api/outfits'))[0].id, created.id)
  assert.ok(store.map.has(LOCAL_KEY)); assert.equal(store.map.has(PREFS_KEY), false)
  const edited = await send('PUT', `/api/outfits/${created.id}`, { name: '改名了', revision: 0, scene }); assert.equal(edited.revision, 1); assert.equal((await get(`/api/outfits/${created.id}`)).name, '改名了')
  // 改一套快照里的搭配：盖住原来的，不多出一套
  const over = await send('PUT', '/api/outfits/o_00000001', { name: '快照搭配改名', revision: 0, scene }); assert.equal(over.id, 'o_00000001'); assert.equal((await get('/api/outfits')).length, 3)
  assert.equal((await send('PATCH', '/api/outfits/o_00000002/favorite', { favorite: false })).favorite, false); assert.equal((await get('/api/outfits/o_00000002')).favorite, false)
  assert.equal((await send('PATCH', `/api/outfits/${created.id}/favorite`, { favorite: true })).favorite, true); assert.equal((await get(`/api/outfits/${created.id}`)).favorite, true)
  await send('DELETE', `/api/outfits/${created.id}?revision=1`); await send('DELETE', '/api/outfits/o_00000002?revision=0')
  assert.deepEqual((await get('/api/outfits')).map((o: any) => o.id), ['o_00000001'])
  // 分套分开：男生那一套看不到女生的改动
  use('MALE'); assert.equal((await get('/api/outfits')).length, 0)
  await assert.rejects(send('PUT', '/api/outfits/not-here', { name: 'x', scene }), (e: any) => e.status === 404)
})

test('本机写：衣物标签与标记、临时状态、今天穿了、偏好', async () => {
  assert.deepEqual((await get('/api/garments/g_00000001/mark')).tags, [])
  const saved = await send('PUT', '/api/garments/g_00000001/mark', { tags: ['上班', ' 上班 ', '百搭'], note: '很常穿', purchasePriceMinor: 19900, purchaseCurrency: 'CNY', purchaseDate: null })
  assert.deepEqual(saved.tags, ['上班', '百搭']); assert.equal(saved.note, '很常穿')
  assert.deepEqual((await get('/api/garments/tags')).items.map((t: any) => t.name).sort(), ['上班', '百搭'])
  assert.deepEqual((await get('/api/closet/garments?tag=百搭')).items.map((g: any) => g.id), ['g_00000001'])
  const hold = await send('PUT', '/api/garments/g_00000001/hold', { status: 'LAUNDRY' }); assert.equal(hold.holdActive, true); assert.equal(hold.holdStatus, 'LAUNDRY'); assert.equal(hold.tags.length, 2)
  assert.deepEqual((await get('/api/garments/marks?ids=g_00000001,g_00000002')).items.map((i: any) => i.holdStatus), ['LAUNDRY', 'NONE'])
  assert.equal((await send('PUT', '/api/garments/g_00000001/hold', { status: 'NONE' })).holdActive, false)
  await assert.rejects(get('/api/garments/nope/mark'), (e: any) => e.status === 404)

  const wear = await send('POST', '/api/wear-logs', { garmentIds: ['g_00000001', 'g_00000003'], recommendationLogId: null })
  assert.deepEqual(wear.garmentIds, ['g_00000001', 'g_00000003']); assert.match(wear.wornOn, /^\d{4}-\d{2}-\d{2}$/)
  const logs = await get(`/api/wear-logs?from=2000-01-01&to=2999-12-31`); assert.equal(logs.length, 1); assert.equal(logs[0].garments[0].name, '奶油针织衫'); assert.equal(logs[0].source, 'MANUAL')
  assert.equal((await get('/api/wear-logs/garments/g_00000001')).count, 1); assert.equal((await get('/api/garments/g_00000001/mark')).wearCount, 1)
  const byOutfit = await send('POST', '/api/wear-logs', { outfitId: 'o_00000002' }); assert.equal(byOutfit.garmentIds.length, 2); assert.equal((await get('/api/wear-logs/outfits')).o_00000002, byOutfit.wornOn)
  assert.equal((await send('PATCH', `/api/wear-logs/${wear.id}`, { note: '加班' })).note, '加班')
  await send('DELETE', `/api/wear-logs/${wear.id}`); assert.equal((await get('/api/wear-logs?from=2000-01-01')).length, 1)
  await assert.rejects(send('POST', '/api/wear-logs', {}), (e: any) => e.status === 400)

  assert.equal((await get('/api/closet/preferences')).wardrobeLayout, 'rack')
  const prefs = await send('PUT', '/api/closet/preferences', { wardrobeLayout: 'grid', wantedLabel: '收藏', wardrobeView: { sort: 'name' } })
  assert.deepEqual([prefs.wardrobeLayout, prefs.wantedLabel, prefs.customized, prefs.defaultWantedLabel, prefs.wardrobeView], ['grid', '收藏', true, '种草', { sort: 'name' }])
  assert.equal((await get('/api/closet/preferences')).wardrobeLayout, 'grid')
  assert.ok(countLocal() >= 2)
  clearLocal(); assert.equal(countLocal(), 0); assert.equal((await get('/api/closet/preferences')).wardrobeLayout, 'rack')
})

test('本机上限：搭配最多 20 套，其余每类最多 200 条，超出提示“这台设备上最多存 N 条，注册后不限”', async () => {
  const scene = { version: 2, elements: [] }
  for (let i = 0; i < MAX_LOCAL_OUTFITS; i++) await send('POST', '/api/outfits', { name: `n${i}`, scene })
  await assert.rejects(send('POST', '/api/outfits', { name: 'n21', scene }), (e: unknown) => e instanceof GuestLimitError && e.message === `这台设备上最多存 ${MAX_LOCAL_OUTFITS} 条，注册后不限`)
  assert.equal(readLocal('FEMALE').outfits.length, MAX_LOCAL_OUTFITS)
  // 已满时改已有的搭配仍可以
  const first = (await get('/api/outfits'))[0]; await send('PUT', `/api/outfits/${first.id}`, { name: 'renamed', scene })
  for (let i = 0; i < MAX_LOCAL_ITEMS; i++) await send('POST', '/api/wear-logs', { garmentIds: ['g_00000001'] })
  await assert.rejects(send('POST', '/api/wear-logs', { garmentIds: ['g_00000001'] }), (e: unknown) => e instanceof GuestLimitError && e.message.includes('200'))
  assert.equal(readLocal('FEMALE').wears.length, MAX_LOCAL_ITEMS)
})

test('本机数据损坏时当作没有；存储不可用时退化为内存', async () => {
  store.map.set(LOCAL_KEY, '{not json'); assert.equal((await get('/api/outfits')).length, 2); assert.equal(store.map.has(LOCAL_KEY), false)
  useStorage({ getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') }, removeItem: () => { throw new Error('denied') } })
  await send('PUT', '/api/garments/g_00000001/mark', { tags: ['a'] }); assert.deepEqual((await get('/api/garments/g_00000001/mark')).tags, ['a'])
})

test('空值：壳层与各页面会读的接口返回同形状的空结果，不弹注册', async () => {
  let opened = 0; onGuestGate(() => { opened++ })
  assert.deepEqual(await get('/api/notifications?limit=20'), { items: [], unread: 0 })
  assert.deepEqual(await get('/api/closet/tasks?page=1&size=50'), []); assert.deepEqual(await get('/api/processing/tasks?page=1'), { items: [] })
  assert.deepEqual(await get('/api/garments/needs-review'), { items: [] }); assert.deepEqual(await get('/api/garments/picture-checks'), { items: [] })
  assert.equal((await get('/api/closet/trash')).total, 0); assert.deepEqual(await get('/api/inspirations?limit=1'), { items: [], nextCursor: null, total: 0, max: 0 })
  assert.deepEqual(await get('/api/collections'), { items: [], max: 0 }); assert.deepEqual(await get('/api/render-capabilities'), []); assert.equal((await get('/api/me/image-render-jobs')).length, 1)
  assert.deepEqual((await get('/api/garments/g_00000001/similar?limit=5')).items, []); assert.deepEqual(await get('/api/garments/g_00000001/processing-status'), { steps: [] })
  assert.equal((await get('/api/me/quota')).limit, 0); assert.equal((await get('/api/me/model-tiers')).render.enabled, false)
  assert.deepEqual(await get('/api/app/analytics'), { enabled: false }); assert.deepEqual(await get('/api/announcements/active?platform=web'), { items: [] })
  assert.deepEqual((await send('POST', '/api/outfit-reviews', { outfitId: 'x' })).blockers, [])
  assert.equal(opened, 0)
})

test('拦下：需要模型、付费或服务器写入的操作抛 GuestGateError（GUEST_SIGN_UP），用户主动的才通知外壳', async () => {
  const reasons: string[] = []; onGuestGate(r => reasons.push(r))
  await gated(send('POST', '/api/closet/garments', {}), 'ADD')
  await gated(send('POST', '/api/closet/quick-intakes', {}), 'ADD')
  await gated(send('POST', '/api/garments/search', {}), 'SEARCH'); await gated(get('/api/garments/search?q=x'), 'SEARCH')
  await gated(send('POST', '/api/garments/batch-recognize', {}), 'ADD'); await gated(send('POST', '/api/garments/g_00000001/recognize', {}), 'ADD')
  await gated(send('POST', '/api/ootd/preparations', {}), 'RENDER'); await gated(send('POST', '/api/creations/jobs', {}), 'RENDER'); await gated(send('POST', '/api/me/person-baselines', {}), 'RENDER')
  await gated(send('POST', '/api/tryon/sessions', {}), 'LIVE'); await gated(send('POST', '/api/tryon/temporary-garments', {}), 'LIVE')
  await gated(send('POST', '/api/agent/sessions/1/messages', {}), 'ASSISTANT'); await gated(get('/api/agent/sessions'), 'ASSISTANT')
  await gated(get('/api/recommendations/t_daily/outfits/k1/swap?garmentId=g'), 'SWAP'); await gated(get('/api/recommendations/t_daily/explain?outfitKey=k1'), 'EXPLAIN')
  await gated(send('PATCH', '/api/style-profile', {}), 'TASTE'); await gated(send('PUT', '/api/me/wearer-profile', {}), 'TASTE')
  await gated(send('PATCH', '/api/garments/g_00000001/metadata', {}), 'SAVE'); await gated(send('POST', '/api/billing/orders', {}), 'SAVE')
  await gated(send('POST', '/api/presets/import', {}), 'ADD'); await gated(get('/api/presets'), 'ADD'); await gated(send('POST', '/api/inspirations', {}), 'ADD')
  assert.equal(reasons.length, 22); assert.equal(reasons[0], 'ADD')
  // 没登记的请求：写操作按“保存”拦下并弹面板；读取只拦下、不弹
  reasons.length = 0
  await gated(send('POST', '/api/something/new', {}), 'SAVE'); assert.deepEqual(reasons, ['SAVE'])
  await gated(get('/api/something/new')); assert.deepEqual(reasons, ['SAVE'])
  await gated(get('/api/tryon/garments?page=1&size=60&query='))
  await gated(send('POST', '/api/wear-details/suggestions', {})); assert.deepEqual(reasons, ['SAVE'])
  // 页面可以按 code 判断，拦截说明是一句友好的话而不是“请求失败”
  await assert.rejects(send('POST', '/api/closet/garments', {}), (e: any) => !/请求失败/.test(e.message) && e.code === 'GUEST_SIGN_UP')
})

test('镜头试穿：能力查询显示入口，相机相关的写操作拦成注册', async () => {
  const caps = await get('/api/tryon/capabilities'); assert.equal(caps.enabled, true); assert.equal(caps.hasHistory, false)
  await gated(send('POST', '/api/tryon/preparations', {}), 'LIVE')
})

test('放行：登录、注册、反馈、公开公告、帮助文章与游客专用接口交回网络；放行表默认全部关闭', () => {
  for (const path of ['/api/auth/me', '/api/auth/login', '/api/auth/registration', '/api/auth/csrf', '/api/feedback', '/api/feedback/options', '/api/public/creations/showcases', '/api/health', '/api/announcements/public?slot=LOGIN', '/api/agent/help', '/api/agent/help/05-account', '/api/guest/try', '/api/app/guest']) assert.equal(guestIntercepts(path, 'GET'), false, path)
  for (const path of ['/api/closet/garments', '/api/outfits', '/api/agent/sessions', '/api/billing/wallet', '/api/anything-else']) assert.equal(guestIntercepts(path, 'GET'), true, path)
  assert.equal(Object.values(passThrough).some(Boolean), false)
  // 以后开放某项试玩：打开对应开关，那一类请求就不再被游客数据源处理
  passThrough['tryon-live'] = true
  try { assert.equal(guestIntercepts('/api/tryon/sessions', 'POST'), false); assert.equal(guestIntercepts('/api/ootd/preparations', 'POST'), true) } finally { passThrough['tryon-live'] = false }
})

test('路由表四类齐全，且每条都有说明', () => {
  const table = routeTable()
  for (const kind of ['read', 'local', 'empty', 'gate']) assert.ok(table.some(r => r.kind === kind), kind)
  assert.ok(table.every(r => r.note && r.method && r.pattern))
  assert.ok(table.filter(r => r.kind === 'gate').every(r => r.reason))
})

test('游客数据源没有快照数据时拦下而不是崩溃', async () => {
  setGuestRuntime({ active: true, snapshot: { ...snapshot, variants: {} }, variant: 'FEMALE' })
  await gated(get('/api/closet/garments'))
})
