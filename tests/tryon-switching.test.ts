import test from 'node:test'
import assert from 'node:assert/strict'
import { SENT_MS, SLOW_MS, STALL_MS, StallWatch, switchView } from '../src/tryon/switching.ts'

test('switch notice: sending, slow, sent with a retry, then gone', () => {
  const sending = { id: 1, kind: 'sending', name: '双马尾', at: 1000 } as const, sent = { ...sending, kind: 'sent' } as const
  assert.equal(switchView(undefined, false, 1000), undefined)
  assert.equal(switchView(sending, false, 1000)?.title, '正在换成「双马尾」')
  assert.match(switchView(sending, false, 1000 + SLOW_MS)!.note, /有点慢/)
  assert.equal(switchView(sent, false, 1500)?.retry, false)
  assert.equal(switchView(sent, false, 5000)?.retry, true)
  assert.equal(switchView(sent, false, 1000 + SENT_MS), undefined)
  assert.equal(switchView(sent, true, 1500)?.tone, 'stalled')
  assert.equal(switchView(undefined, true, 1500)?.title, '画面停住了')
})

test('stall watch: only a picture that was moving can stall', () => {
  const watch = new StallWatch()
  assert.equal(watch.update(0, 0), false)
  assert.equal(watch.update(0, 60_000), false, 'no frame counter, no verdict')
  assert.equal(watch.update(5, 61_000), false)
  assert.equal(watch.update(5, 61_000 + STALL_MS - 1), false)
  assert.equal(watch.update(5, 61_000 + STALL_MS), true)
  assert.equal(watch.update(6, 64_000), false)
})
