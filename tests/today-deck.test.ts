import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ApiError } from '../src/domain/apiError.ts'
import { setActiveAccount } from '../src/domain/accountSession.ts'
import { dropRecommendationMemory, getRecommendationHit, invalidateRecommendations, markRecommendationChecked, rememberRecommendation, useRecommendationStorage, type StorageLike } from '../src/recommend/session.ts'
import { isRunExpired, rejectsDeck, settleRestored, verifyRestored } from '../src/today/coldStart.ts'
import { FIRST_BATCH, MORE_BATCH, appendUnique, collageSlots, coverTint, outfitKey, stampOpacity, swipeOutcome, TODAY_OCCASIONS } from '../src/today/deck.ts'

const url = (p: string) => `/media/${p}`

test('today: occasions map to existing enum values only', () => {
  const known = new Set(['DAILY', 'COMMUTE', 'DATE', 'SPORT', 'OUTDOOR', 'FORMAL', 'TRAVEL', 'HOME'])
  assert.ok(TODAY_OCCASIONS.every(o => known.has(o.value)))
  assert.equal(TODAY_OCCASIONS[0].value, 'DAILY')
})

test('today: collage places one piece per group, outer behind, skips pieces without images', () => {
  const slots = collageSlots([
    { id: 't', role: 'TOP', displayUrl: 'a.png' }, { id: 'o', role: 'OUTER', displayUrl: 'b.png' }, { id: 'b', role: 'BOTTOM', displayUrl: 'c.png' },
    { id: 's', role: 'SHOES', displayUrl: 'd.png' }, { id: 'i', role: 'INNER', displayUrl: 'e.png' }, { id: 'h', role: 'HAT', displayUrl: null },
  ], url)
  assert.deepEqual(slots.map(s => s.id), ['o', 't', 'b', 's'])
  assert.equal(slots[0]!.url, '/media/b.png')
})

test('today: with a dress the outer moves aside', () => {
  const slots = collageSlots([{ id: 'd', role: 'ONE_PIECE', displayUrl: 'a' }, { id: 'o', role: 'OUTER', displayUrl: 'b' }], url)
  assert.deepEqual(slots.find(s => s.id === 'o')!.left, 50)
})

test('today: tint follows the first main garment colour family, neutral when unknown', () => {
  assert.equal(coverTint([{ id: '1', role: 'SHOES', color: '黑色' }, { id: '2', role: 'TOP', color: '酒红' }]), '#B8404A')
  assert.equal(coverTint([{ id: '1', role: 'TOP', color: '' }]), '#DCCBAA')
})

test('today: refills skip outfits already seen', () => {
  const o = (...ids: string[]) => ({ garments: ids.map(id => ({ id })) })
  const seen = new Set([outfitKey(['a', 'b'])])
  const next = appendUnique([o('a', 'b')], seen, [o('b', 'a'), o('c', 'd'), o('d', 'c')])
  assert.equal(next.length, 2)
  assert.ok(seen.has('c,d'))
})

test('today: swipe needs distance or a quick flick in the same direction', () => {
  assert.equal(swipeOutcome(120, 0), 1)
  assert.equal(swipeOutcome(-95, 0), -1)
  assert.equal(swipeOutcome(40, 0.9), 1)
  assert.equal(swipeOutcome(40, -0.9), 0)
  assert.equal(swipeOutcome(20, 2), 0)
  assert.equal(stampOpacity(45, 1), 0.5)
  assert.equal(stampOpacity(45, -1), 0)
})

test('today: the worn card only comes back on the same day and for the same account', async () => {
  const { readWorn, saveWorn } = await import('../src/today/worn.ts')
  const map = new Map<string, string>(); const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) } }
  const day = new Date(2026, 10, 11, 9)
  saveWorn('amy', { date: day.toDateString(), name: '周末', garments: [{ id: 'g', role: 'TOP', color: '白', displayUrl: 'a', name: 'T' }] }, store)
  assert.equal(readWorn('amy', new Date(2026, 10, 11, 22), store)?.name, '周末')
  assert.equal(readWorn('amy', new Date(2026, 10, 12, 8), store), null)
  assert.equal(readWorn('bob', day, store), null)
})

test('today: batch sizes stay within the server limit of 1 to 5 outfits', () => {
  for (const n of [FIRST_BATCH, MORE_BATCH]) assert.ok(n >= 1 && n <= 5)
})

test('today: saved outfit scenes become collage pieces without person stickers', async () => {
  const { scenePieces } = await import('../src/today/deck.ts')
  const pieces = scenePieces({ elements: [
    { garmentId: 'b', role: 'BOTTOM', assetUrl: 'b.png', zIndex: 2 }, { garmentId: 'p', kind: 'PERSON_PART', role: 'TOP', assetUrl: 'p.png', zIndex: 0 }, { garmentId: 't', role: 'TOP', assetUrl: 't.png', zIndex: 1 },
  ] })
  assert.deepEqual(pieces.map(p => p.id), ['t', 'b'])
})

// 冷启动：本机读来的卡组先核对服务端指纹（设计“今天页冷启动”）。
function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return { get length() { return data.size }, key: i => [...data.keys()][i] ?? null, getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v) }, removeItem: k => { data.delete(k) } }
}
/** 模拟“刷新后冷启动”：账号和本机存储里留着上次的卡组，内存是空的。 */
function coldPage(saved: string | null) {
  setActiveAccount(null); invalidateRecommendations()
  useRecommendationStorage(memoryStorage())
  setActiveAccount('alice')
  rememberRecommendation('alice', 'today', 'daily', { runId: 'old', index: 2 }, undefined, saved)
  dropRecommendationMemory()
  return getRecommendationHit<{ runId: string; index: number }>('alice', 'today', 'daily')!
}
function counters(freshness: string | null | Error) {
  const calls = { freshness: 0, recommend: 0 }
  return {
    calls,
    read: async () => { calls.freshness++; if (freshness instanceof Error) throw freshness; return { freshness } },
    recompute: async () => { calls.recommend++; return { runId: 'new' } },
  }
}
const finish = () => { useRecommendationStorage(undefined); setActiveAccount(null) }

test('cold start: a deck restored from the device is shown at once and costs one freshness read, no recommendation', async () => {
  const hit = coldPage('stamp-1')
  assert.deepEqual(hit.value, { runId: 'old', index: 2 }, 'same place as before the refresh')
  assert.equal(hit.needsCheck, true)
  const c = counters('stamp-1')
  const result = await settleRestored(hit.freshness, c.read, c.recompute)
  assert.equal(result.verdict, 'same')
  assert.equal(result.deck, undefined)
  assert.deepEqual(c.calls, { freshness: 1, recommend: 0 })
  markRecommendationChecked('alice', 'today', 'daily')
  assert.equal(getRecommendationHit('alice', 'today', 'daily')!.needsCheck, false)
  finish()
})

test('cold start: a different stamp recomputes exactly once', async () => {
  const hit = coldPage('stamp-1')
  const c = counters('stamp-2')
  const result = await settleRestored(hit.freshness, c.read, c.recompute)
  assert.equal(result.verdict, 'changed')
  assert.deepEqual(result.deck, { runId: 'new' })
  assert.deepEqual(c.calls, { freshness: 1, recommend: 1 })
  finish()
})

test('cold start: a failed freshness read keeps the old deck and does not retry', async () => {
  const hit = coldPage('stamp-1')
  const failed = counters(new Error('offline'))
  assert.equal((await settleRestored(hit.freshness, failed.read, failed.recompute)).verdict, 'unknown')
  assert.deepEqual(failed.calls, { freshness: 1, recommend: 0 })
  const refused = counters(new ApiError('boom', 503))
  assert.equal(await verifyRestored('stamp-1', refused.read), 'unknown')
  const nothing = counters(null)
  assert.equal(await verifyRestored('stamp-1', nothing.read), 'unknown', 'the server could not tell')
  assert.deepEqual([refused.calls.recommend, nothing.calls.recommend], [0, 0])
  finish()
})

test('cold start: a deck without a stamp is treated as different without asking', async () => {
  const hit = coldPage(null)
  assert.equal(hit.freshness, null)
  const c = counters('stamp-1')
  const result = await settleRestored(hit.freshness, c.read, c.recompute)
  assert.equal(result.verdict, 'changed')
  assert.deepEqual(c.calls, { freshness: 0, recommend: 1 })
  finish()
})

test('expired runs and rejected decks are recognised by status and code', () => {
  assert.equal(isRunExpired(new ApiError('推荐已过期', 410, 'RECOMMENDATION_EXPIRED')), true)
  assert.equal(isRunExpired(new ApiError('gone', 410)), true)
  assert.equal(isRunExpired(new ApiError('x', 409, 'WARDROBE_CHANGED')), false)
  assert.equal(isRunExpired(new Error('network')), false)
  assert.equal(rejectsDeck(new ApiError('衣物不可用', 400)), true)
  assert.equal(rejectsDeck(new ApiError('busy', 503)), false)
  assert.equal(rejectsDeck(new Error('offline')), false)
})
