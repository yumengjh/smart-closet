import assert from 'node:assert/strict'
import test from 'node:test'
import { setActiveAccount } from '../src/domain/accountSession.ts'
import { fetchRecommendation, getRecommendation, invalidateRecommendations, recommendationKey, recommendationRevision, rememberRecommendation } from '../src/recommend/session.ts'

test('a recommendation expires and keeps counts and ordered inputs distinct', t => {
  invalidateRecommendations()
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T06:00:00Z') })
  const key = recommendationKey({ count: 3, requiredGarmentIds: ['a', 'b'] })
  assert.equal(key, recommendationKey({ requiredGarmentIds: ['a', 'b'], count: 3 }))
  assert.notEqual(key, recommendationKey({ count: 5, requiredGarmentIds: ['a', 'b'] }))
  assert.notEqual(key, recommendationKey({ count: 3, requiredGarmentIds: ['b', 'a'] }))
  rememberRecommendation('alice', 'today', key, { runId: 'original' })
  t.mock.timers.tick(4 * 60_000)
  assert.deepEqual(getRecommendation('alice', 'today', key), { runId: 'original' })
  rememberRecommendation('alice', 'today', key, { runId: 'original', position: 2 })
  t.mock.timers.tick(60_000)
  assert.equal(getRecommendation('alice', 'today', key), undefined)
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
