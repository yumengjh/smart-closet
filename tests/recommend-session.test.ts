import assert from 'node:assert/strict'
import test from 'node:test'
import { markAccountStale, setActiveAccount } from '../src/domain/accountSession.ts'
import {
  dropRecommendationMemory, fetchRecommendation, flushRecommendations, forgetRecommendation, getRecommendation, getRecommendationHit, invalidateRecommendations, markRecommendationChecked,
  MAX_STORED_BYTES, persistRecommendation, recommendationKey, recommendationRevision, rememberRecommendation, useRecommendationStorage, type StorageLike,
} from '../src/recommend/session.ts'

test('a recommendation expires and keeps counts and ordered inputs distinct', t => {
  invalidateRecommendations()
  useRecommendationStorage(null)
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T06:00:00Z') })
  const key = recommendationKey({ count: 3, requiredGarmentIds: ['a', 'b'] })
  assert.equal(key, recommendationKey({ requiredGarmentIds: ['a', 'b'], count: 3 }))
  assert.notEqual(key, recommendationKey({ count: 5, requiredGarmentIds: ['a', 'b'] }))
  assert.notEqual(key, recommendationKey({ count: 3, requiredGarmentIds: ['b', 'a'] }))
  // 白名单之外的模式（如今日灵感）仍是 5 分钟内存复用。
  rememberRecommendation('alice', 'inspiration', key, { runId: 'original' })
  t.mock.timers.tick(4 * 60_000)
  assert.deepEqual(getRecommendation('alice', 'inspiration', key), { runId: 'original' })
  rememberRecommendation('alice', 'inspiration', key, { runId: 'original', position: 2 })
  t.mock.timers.tick(60_000)
  assert.equal(getRecommendation('alice', 'inspiration', key), undefined)
  useRecommendationStorage(undefined)
})

test('account switches invalidate both reusable results and in-flight requests', async () => {
  setActiveAccount('alice')
  const revision = recommendationRevision()
  let requests = 0
  const load = async () => ++requests
  const first = fetchRecommendation('alice', 'today', 'daily', load)
  assert.equal(fetchRecommendation('alice', 'today', 'daily', load), first)
  assert.equal(await fetchRecommendation('bob', 'today', 'daily', load), 2)
  setActiveAccount('bob')
  assert.equal(await first, 1)
  rememberRecommendation('alice', 'today', 'daily', { runId: 'stale' }, revision)
  assert.equal(getRecommendation('alice', 'today', 'daily'), undefined)
  assert.equal(await fetchRecommendation('bob', 'today', 'daily', load), 3)
  setActiveAccount(null)
})

/** 内存里的假本机存储，可以数写入次数、模拟配额满。 */
function fakeStorage(options: { failWrites?: boolean } = {}) {
  const data = new Map<string, string>()
  const calls = { set: 0 }
  const storage: StorageLike = {
    get length() { return data.size },
    key: index => [...data.keys()][index] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { calls.set++; if (options.failWrites) throw new DOMException('full', 'QuotaExceededError'); data.set(key, value) },
    removeItem: key => { data.delete(key) },
  }
  return { storage, data, calls }
}
const NOON = new Date('2026-12-16T04:00:00Z')

function start(t: { mock: { timers: { enable(options: { apis: ('Date' | 'setTimeout')[]; now: Date }): void } } }, options: Parameters<typeof fakeStorage>[0] = {}) {
  setActiveAccount(null)
  invalidateRecommendations()
  const fake = fakeStorage(options)
  useRecommendationStorage(fake.storage)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: NOON })
  setActiveAccount('alice')
  return fake
}
function finish() { useRecommendationStorage(undefined); setActiveAccount(null) }

test('whitelisted modes are written to the device, others stay in memory only', t => {
  const { data } = start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'r1', index: 0 }, undefined, 'stamp-1')
  rememberRecommendation('alice', 'today-selection', 'selected-conditions', { occasion: 'DATE' })
  rememberRecommendation('alice', 'daily-preview', '', { key: 'first' })
  rememberRecommendation('alice', 'inspiration', 'k', { data: 1 })
  rememberRecommendation('alice', 'welcome-handoff', '', { runId: 'handoff' })
  assert.deepEqual([...data.keys()], ['yuda.reco.v1:alice'])
  const doc = JSON.parse(data.get('yuda.reco.v1:alice')!)
  assert.equal(doc.v, 1)
  assert.equal(doc.day, '2026-12-16')
  assert.deepEqual(Object.keys(doc.entries).sort(), ['daily-preview', 'today', 'today-selection'])
  assert.equal(doc.entries.today.k.freshness, 'stamp-1')
  assert.doesNotMatch(data.get('yuda.reco.v1:alice')!, /handoff|"data":1/)
  finish()
})

test('a deck read back from the device must be checked, and keeps its place and stamp', t => {
  const { data } = start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'r1', index: 2 }, undefined, 'stamp-1')
  const fresh = getRecommendationHit('alice', 'today', 'k')!
  assert.equal(fresh.needsCheck, false, 'just computed from the server')
  dropRecommendationMemory()
  assert.equal(data.size, 1)
  const restored = getRecommendationHit<{ runId: string; index: number }>('alice', 'today', 'k')!
  assert.deepEqual(restored.value, { runId: 'r1', index: 2 })
  assert.equal(restored.freshness, 'stamp-1')
  assert.equal(restored.needsCheck, true)
  markRecommendationChecked('alice', 'today', 'k')
  assert.equal(getRecommendationHit('alice', 'today', 'k')!.needsCheck, false)
  t.mock.timers.tick(6 * 60_000)
  const later = getRecommendationHit('alice', 'today', 'k')!
  assert.deepEqual(later.value, { runId: 'r1', index: 2 }, 'no five minute limit for the deck')
  assert.equal(later.needsCheck, true, 'but it is checked again after a while')
  assert.equal(getRecommendation('bob', 'today', 'k'), undefined, 'one account never reads another')
  finish()
})

test('a new deck keeps its stamp when the same deck is put back, and replaces it for a new result', t => {
  start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'r1' }, undefined, 'stamp-1')
  rememberRecommendation('alice', 'today', 'k', { runId: 'r1', index: 1 }, undefined, 'stamp-1')
  assert.equal(getRecommendationHit('alice', 'today', 'k')!.freshness, 'stamp-1')
  rememberRecommendation('alice', 'today', 'k', { runId: 'r2' }, undefined, 'stamp-2')
  assert.equal(getRecommendationHit('alice', 'today', 'k')!.freshness, 'stamp-2')
  rememberRecommendation('alice', 'today', 'k', { runId: 'r2' })
  assert.equal(getRecommendationHit('alice', 'today', 'k')!.freshness, 'stamp-2', 'omitting the stamp keeps it')
  finish()
})

test('a stored deck from another day is discarded, on both the Shanghai and the local date', t => {
  const { data } = start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'r1' }, undefined, 's')
  dropRecommendationMemory()
  t.mock.timers.tick(24 * 3_600_000)
  assert.equal(getRecommendation('alice', 'today', 'k'), undefined)
  assert.equal(data.has('yuda.reco.v1:alice'), false, 'the whole document goes')
  rememberRecommendation('alice', 'today', 'k', { runId: 'r2' }, undefined, 's')
  // The in-memory copy also stops at midnight.
  t.mock.timers.tick(24 * 3_600_000)
  assert.equal(getRecommendation('alice', 'today', 'k'), undefined)
  finish()
})

test('a stored document that is not ours is dropped instead of breaking the page', t => {
  const { data } = start(t)
  data.set('yuda.reco.v1:alice', '{not json')
  assert.equal(getRecommendation('alice', 'today', 'k'), undefined)
  assert.equal(data.has('yuda.reco.v1:alice'), false)
  dropRecommendationMemory()
  data.set('yuda.reco.v1:alice', JSON.stringify({ v: 2, day: '2026-12-16', localDay: NOON.toDateString(), entries: {} }))
  assert.equal(getRecommendation('alice', 'today', 'k'), undefined)
  assert.equal(data.has('yuda.reco.v1:alice'), false)
  finish()
})

test('invalidation and leaving or switching accounts clear every account on the device', t => {
  const { data } = start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'a' }, undefined, 's')
  data.set('yuda.reco.v1:carol', '{}')
  data.set('unrelated', 'keep')
  const before = recommendationRevision()
  invalidateRecommendations()
  assert.deepEqual([...data.keys()], ['unrelated'])
  assert.ok(recommendationRevision() > before)
  assert.equal(getRecommendation('alice', 'today', 'k'), undefined)

  rememberRecommendation('alice', 'today', 'k', { runId: 'a' }, undefined, 's')
  assert.equal(data.has('yuda.reco.v1:alice'), true)
  setActiveAccount('bob')
  assert.equal(data.has('yuda.reco.v1:alice'), false, 'switching account')
  rememberRecommendation('bob', 'today', 'k', { runId: 'b' }, undefined, 's')
  setActiveAccount(null)
  assert.equal(data.has('yuda.reco.v1:bob'), false, 'signing out')
  finish()
})

test('opening the page already signed in keeps this account but removes what others left', t => {
  const { data } = start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'a' }, undefined, 's')
  setActiveAccount(null)
  assert.equal(data.has('yuda.reco.v1:alice'), false)
  // A reload: the device keeps alice's deck and a stranger's leftovers; the page then learns it is alice.
  data.set('yuda.reco.v1:alice', JSON.stringify({ v: 1, day: '2026-12-16', localDay: NOON.toDateString(), entries: { today: { k: { value: { runId: 'a' }, freshness: 's', savedAt: 1 } } } }))
  data.set('yuda.reco.v1:mallory', '{}')
  setActiveAccount('alice')
  assert.equal(data.has('yuda.reco.v1:mallory'), false)
  assert.deepEqual(getRecommendation('alice', 'today', 'k'), { runId: 'a' })
  finish()
})

test('forgetting a deck removes it from the device too', t => {
  const { data } = start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'a' }, undefined, 's')
  rememberRecommendation('alice', 'today', 'j', { runId: 'b' }, undefined, 's')
  forgetRecommendation('alice', 'today', 'k')
  assert.deepEqual(Object.keys(JSON.parse(data.get('yuda.reco.v1:alice')!).entries.today), ['j'])
  dropRecommendationMemory()
  assert.equal(getRecommendation('alice', 'today', 'k'), undefined, 'not resurrected by the next read')
  forgetRecommendation('alice', 'today', 'j')
  assert.equal(data.has('yuda.reco.v1:alice'), false)
  finish()
})

test('only three decks per mode are kept, the least recently used one goes first', t => {
  const { data } = start(t)
  for (const key of ['a', 'b', 'c']) rememberRecommendation('alice', 'today', key, { key }, undefined, 's')
  getRecommendation('alice', 'today', 'a')
  rememberRecommendation('alice', 'today', 'd', { key: 'd' }, undefined, 's')
  assert.deepEqual(Object.keys(JSON.parse(data.get('yuda.reco.v1:alice')!).entries.today), ['c', 'a', 'd'])
  finish()
})

test('a document over 512 KB is not written and leaves no older copy behind; memory still works', t => {
  const { data } = start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'small' }, undefined, 's')
  assert.equal(data.has('yuda.reco.v1:alice'), true)
  const big = { runId: 'big', filler: 'x'.repeat(MAX_STORED_BYTES) }
  rememberRecommendation('alice', 'today', 'k', big, undefined, 's')
  assert.equal(data.has('yuda.reco.v1:alice'), false)
  assert.equal(getRecommendation<typeof big>('alice', 'today', 'k')!.runId, 'big')
  finish()
})

test('Chinese text is measured in bytes, not characters', t => {
  const { data } = start(t)
  const value = { text: '衣'.repeat(Math.ceil(MAX_STORED_BYTES / 3) - 100) }
  rememberRecommendation('alice', 'today', 'k', value, undefined, 's')
  assert.equal(data.has('yuda.reco.v1:alice'), true, 'just under the limit')
  rememberRecommendation('alice', 'today', 'k', { text: value.text + '衣'.repeat(200) }, undefined, 's')
  assert.equal(data.has('yuda.reco.v1:alice'), false)
  finish()
})

test('a full or blocked device store is ignored and never touches the in-memory deck', t => {
  const { calls } = start(t, { failWrites: true })
  assert.doesNotThrow(() => rememberRecommendation('alice', 'today', 'k', { runId: 'a' }, undefined, 's'))
  assert.ok(calls.set > 0, 'it did try')
  assert.deepEqual(getRecommendation('alice', 'today', 'k'), { runId: 'a' })
  useRecommendationStorage({ ...fakeStorage().storage, getItem() { throw new Error('blocked') }, key() { throw new Error('blocked') }, get length(): number { throw new Error('blocked') } })
  dropRecommendationMemory()
  assert.doesNotThrow(() => getRecommendation('alice', 'today', 'k'))
  assert.doesNotThrow(() => invalidateRecommendations())
  useRecommendationStorage(null)
  assert.doesNotThrow(() => rememberRecommendation('alice', 'today', 'k', { runId: 'b' }, undefined, 's'))
  finish()
})

test('position changes are saved once after a short pause, not on every step', t => {
  const { data, calls } = start(t)
  rememberRecommendation('alice', 'today', 'k', { runId: 'a', index: 0 }, undefined, 's')
  const after = calls.set
  const deck = getRecommendation<{ runId: string; index: number }>('alice', 'today', 'k')!
  for (let i = 1; i <= 5; i++) { deck.index = i; persistRecommendation('alice', 'today', 'k') }
  assert.equal(calls.set, after, 'nothing is written while the swiping goes on')
  t.mock.timers.tick(299)
  assert.equal(calls.set, after)
  t.mock.timers.tick(1)
  assert.equal(calls.set, after + 1)
  assert.equal(JSON.parse(data.get('yuda.reco.v1:alice')!).entries.today.k.value.index, 5)
  deck.index = 6; persistRecommendation('alice', 'today', 'k')
  flushRecommendations()
  assert.equal(JSON.parse(data.get('yuda.reco.v1:alice')!).entries.today.k.value.index, 6, 'hiding the page flushes at once')
  persistRecommendation('alice', 'today', 'missing')
  persistRecommendation('alice', 'inspiration', 'k')
  t.mock.timers.tick(1000)
  assert.equal(calls.set, after + 2, 'unknown decks and other modes are never saved')
  finish()
})

test('a stale page writes nothing to the device', t => {
  const { calls } = start(t)
  markAccountStale()
  rememberRecommendation('alice', 'today', 'k', { runId: 'a' }, undefined, 's')
  assert.equal(calls.set, 0)
  assert.equal(getRecommendation('alice', 'today', 'k'), undefined)
  finish()
})
