import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CACHE_KEY, GUEST_KEY, MAX_CACHE, MAX_PICKS, MAX_WANTS, PREFS_KEY, addWant, cacheGet, cachePut, clearGuest, guestCounts, hasGuestData, readGuest, readPrefs,
  removeWant, setPick, tryCacheKey, updatePrefs, useStorage, withProfile, writeGuest,
} from '../src/guest/local.ts'

const fake = () => { const map = new Map<string, string>(); return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) }, removeItem: (k: string) => { map.delete(k) } } }

test('没有记录时是空的，写入后补幂等键，清除后回到空', () => {
  const store = fake(); useStorage(store)
  assert.equal(hasGuestData(readGuest()), false)
  const saved = writeGuest(setPick(readGuest(), 'p1', true).data, 123)
  assert.match(saved.transferKey ?? '', /^[A-Za-z0-9_-]{8,64}$/)
  assert.equal(saved.updatedAt, 123)
  assert.deepEqual(readGuest().picks, ['p1'])
  // 再写一次幂等键不变
  assert.equal(writeGuest(readGuest()).transferKey, saved.transferKey)
  clearGuest(); assert.equal(store.map.has(GUEST_KEY), false); assert.equal(hasGuestData(readGuest()), false)
  useStorage(null)
})

test('单品最多 30 件，想穿最多 20 套，重复的不重复加', () => {
  useStorage(fake())
  let data = readGuest()
  for (let i = 0; i < MAX_PICKS; i++) data = setPick(data, `p${i}`, true).data
  assert.equal(data.picks.length, MAX_PICKS)
  const full = setPick(data, 'extra', true); assert.equal(full.full, true); assert.equal(full.data.picks.length, MAX_PICKS)
  assert.equal(setPick(data, 'p0', true).full, false)
  assert.equal(setPick(data, 'p0', false).data.picks.length, MAX_PICKS - 1)
  let wants = readGuest()
  for (let i = 0; i < MAX_WANTS; i++) wants = addWant(wants, { kind: 'SHOWCASE', outfitId: `o${i}` }).data
  assert.equal(addWant(wants, { kind: 'SHOWCASE', outfitId: 'more' }).status, 'full')
  assert.equal(addWant(wants, { kind: 'SHOWCASE', outfitId: 'o0' }).status, 'exists')
  // 同一场合、同一组单品（顺序不同）算同一套
  const a = addWant(readGuest(), { kind: 'TRY', occasion: 'DATE', presetIds: ['a', 'b', 'c'] }).data
  assert.equal(addWant(a, { kind: 'TRY', occasion: 'DATE', presetIds: ['c', 'a', 'b'] }).status, 'exists')
  assert.equal(addWant(a, { kind: 'TRY', occasion: 'DAILY', presetIds: ['c', 'a', 'b'] }).status, 'added')
  assert.equal(removeWant(a, { kind: 'TRY', occasion: 'DATE', presetIds: ['b', 'c', 'a'] }).wants.length, 0)
  useStorage(null)
})

test('损坏的数据、版本不对的数据恢复成空，并清掉坏数据', () => {
  for (const bad of ['{不是json', '[1,2]', '{"v":2,"picks":["a"]}', 'null']) {
    const store = fake(); store.setItem(GUEST_KEY, bad); useStorage(store)
    assert.equal(hasGuestData(readGuest()), false, bad)
    assert.equal(store.map.has(GUEST_KEY), false, `${bad} 应被清掉`)
  }
  // 能用的部分保留，坏条目丢掉，超限截断
  const store = fake(); useStorage(store)
  store.setItem(GUEST_KEY, JSON.stringify({ v: 1, profile: { sex: 'X', styles: ['甜美', '法式', '老钱风', '多出来的'] }, picks: ['a', 'a', 5, 'b'], wants: [{ kind: 'TRY', occasion: 'NOPE', presetIds: ['a', 'b'] }, { kind: 'SHOWCASE', outfitId: 'o' }, { kind: 'TRY', occasion: 'DATE', presetIds: ['a'] }], transferKey: 'bad key!', updatedAt: 'x' }))
  const data = readGuest()
  assert.equal(data.profile.sex, null); assert.deepEqual(data.profile.styles, ['甜美', '法式', '老钱风'])
  assert.deepEqual(data.picks, ['a', 'b']); assert.deepEqual(data.wants, [{ kind: 'SHOWCASE', outfitId: 'o' }])
  assert.equal(data.transferKey, null); assert.equal(data.updatedAt, 0)
  useStorage(null)
})

test('存储不可用时退化为内存，不报错', () => {
  const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') }, removeItem: () => { throw new Error('denied') } }
  useStorage(broken)
  const saved = writeGuest(setPick(readGuest(), 'p1', true).data)
  assert.deepEqual(readGuest().picks, ['p1'])
  assert.ok(saved.transferKey)
  const prefs = updatePrefs({ variant: 'MALE' }); assert.equal(prefs.variant, 'MALE'); assert.equal(readPrefs().variant, 'MALE')
  clearGuest(); assert.equal(hasGuestData(readGuest()), false)
  useStorage(null)
})

test('转移弹窗的数字：单品合并去重，搭配只数试搭', () => {
  let data = withProfile(readGuest(), 'FEMALE', ['甜美'])
  data = { ...data, picks: ['a', 'b'], wants: [{ kind: 'TRY', occasion: 'DATE', presetIds: ['b', 'c'] }, { kind: 'SHOWCASE', outfitId: 'o1' }] }
  assert.deepEqual(guestCounts(data), { garments: 3, outfits: 1, showcase: 1 })
  assert.equal(hasGuestData(withProfile(readGuest(), 'MALE', [])), true, '只有偏好也算有记录')
})

test('显示设置：访客 id 第一次生成并保持，清除记录不动它；坏值回到默认', () => {
  const store = fake(); useStorage(store)
  const first = readPrefs()
  assert.match(first.visitorId, /^[0-9a-f-]{36}$/i)
  assert.equal(readPrefs().visitorId, first.visitorId)
  assert.equal(first.occasion, 'DAILY'); assert.equal(first.rackView, 'hanger'); assert.equal(first.tipShown, false)
  assert.equal(updatePrefs({ rackView: 'flat', variant: 'FEMALE', tipShown: true }).visitorId, first.visitorId)
  clearGuest(); assert.equal(readPrefs().visitorId, first.visitorId); assert.equal(readPrefs().rackView, 'flat')
  store.setItem(PREFS_KEY, JSON.stringify({ visitorId: 'x', variant: 'NOPE', occasion: 'NOPE', rackView: 'zzz' }))
  const repaired = readPrefs(); assert.notEqual(repaired.visitorId, 'x'); assert.equal(repaired.variant, null); assert.equal(repaired.occasion, 'DAILY')
  useStorage(null)
})

test('试搭缓存键：顺序无关，条件不同键不同；本机缓存最多 20 条，最近用过的留下', () => {
  assert.equal(tryCacheKey('v1', ['b', 'a'], 'DATE', ['法式', '甜美'], 'FEMALE'), tryCacheKey('v1', ['a', 'b'], 'DATE', ['甜美', '法式'], 'FEMALE'))
  const base = tryCacheKey('v1', ['a', 'b'], 'DATE', [], null)
  for (const other of [tryCacheKey('v2', ['a', 'b'], 'DATE', [], null), tryCacheKey('v1', ['a', 'c'], 'DATE', [], null), tryCacheKey('v1', ['a', 'b'], 'SPORT', [], null), tryCacheKey('v1', ['a', 'b'], 'DATE', ['甜美'], null), tryCacheKey('v1', ['a', 'b'], 'DATE', [], 'MALE')]) assert.notEqual(other, base)
  const store = fake(); useStorage(store)
  const result = { outfits: [{ items: [{ presetId: 'a', role: 'TOP' }], highlights: ['x'] }], cached: false }
  for (let i = 0; i < MAX_CACHE + 5; i++) cachePut(`k${i}`, result)
  assert.equal(cacheGet('k0'), null); assert.deepEqual(cacheGet(`k${MAX_CACHE + 4}`), result)
  assert.equal(JSON.parse(store.map.get(CACHE_KEY)!).length, MAX_CACHE)
  cacheGet('k5'); cachePut('new', result); assert.ok(cacheGet('k5'), '刚用过的不被挤掉')
  store.setItem(CACHE_KEY, '坏的'); assert.equal(cacheGet('k5'), null)
  useStorage(null)
})
