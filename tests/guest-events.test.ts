import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BATCH_SIZE, GuestBatcher, QUEUE_LIMIT, cleanProps, referrerHost, validRoute, type GuestBatch } from '../src/guest/events.ts'

test('属性只留白名单里的键与值，count 必须是整数', () => {
  assert.deepEqual(cleanProps({ occasion: 'DATE', reason: 'WANT', from: 'sheet', count: 3 }), { occasion: 'DATE', reason: 'WANT', from: 'sheet', count: 3 })
  assert.deepEqual(cleanProps({ occasion: '约会', dir: 'up', count: 1.5, variant: 'FEMALE', step: 'pick' } as never), { variant: 'FEMALE', step: 'pick' })
  assert.deepEqual(cleanProps({ username: 'x', name: '白衬衫' } as never), {})
  assert.deepEqual(cleanProps(undefined), {})
})
test('路由模板与来源域名', () => {
  assert.equal(validRoute('/today'), true); assert.equal(validRoute('today'), false); assert.equal(validRoute('/a?b=1'), false); assert.equal(validRoute('/' + 'x'.repeat(70)), false)
  assert.equal(referrerHost('https://www.xiaohongshu.com/explore/1?x=2', 'closet.example'), 'www.xiaohongshu.com')
  assert.equal(referrerHost('https://closet.example/a', 'closet.example'), null); assert.equal(referrerHost('', 'x'), null); assert.equal(referrerHost('android-app://x', 'x'), null); assert.equal(referrerHost('不是地址', 'x'), null)
})
test('攒满 20 条才提示发送；flush 每批最多 20 条，来源与落地页只带在第一批', async () => {
  const sent: GuestBatch[] = []
  const b = new GuestBatcher(batch => { sent.push(batch) }, () => 42)
  b.setLanding('a.com', '/today'); b.setLanding('b.com', '/x')
  for (let i = 0; i < BATCH_SIZE - 1; i++) assert.equal(b.push('page', '/today'), false)
  assert.equal(b.push('swipe', '/today', { dir: 'left' }), true)
  b.push('page', '/wardrobe')
  await b.flush()
  assert.equal(sent.length, 2); assert.equal(sent[0].events.length, 20); assert.equal(sent[1].events.length, 1)
  assert.deepEqual([sent[0].referrer, sent[0].landing, sent[1].referrer, sent[1].landing], ['a.com', '/today', null, null])
  assert.deepEqual(sent[0].events[19], { name: 'swipe', route: '/today', atMs: 42, props: { dir: 'left' } })
  assert.equal(b.size, 0); await b.flush(); assert.equal(sent.length, 2)
})
test('不认识的事件名与不合格的路由丢掉；队列有上限；发送失败静默', async () => {
  const b = new GuestBatcher(() => { throw new Error('offline') })
  assert.equal(b.push('hack' as never, '/today'), false); b.push('page', 'today'); assert.equal(b.size, 0)
  for (let i = 0; i < QUEUE_LIMIT + 30; i++) b.push('page', '/today')
  assert.equal(b.size, QUEUE_LIMIT)
  await b.flush(); assert.equal(b.size, 0)
  b.push('page', '/today'); b.clear(); assert.equal(b.size, 0)
})
