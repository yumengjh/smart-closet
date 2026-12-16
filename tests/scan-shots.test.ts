import test from 'node:test'
import assert from 'node:assert/strict'
import { FistTrigger, candidates, primaryIndex, toHint } from '../src/lab/scanShots.ts'

test('candidates turn votes into the top three shares', () => {
  const votes = new Array(13).fill(0); votes[3] = 3; votes[1] = 1; votes[2] = 0.5; votes[0] = 0.01
  const out = candidates(votes)
  assert.deepEqual(out.map(c => c.label), ['长袖外套', '长袖上衣', '短袖外套'])
  assert.ok(Math.abs(out[0].share - 3 / 4.51) < 1e-9)
  assert.deepEqual(candidates(new Array(13).fill(0)), [])
})

test('primary garment is the big one near the middle', () => {
  const small = { x: 0, y: 0, w: 100, h: 100 }, big = { x: 300, y: 100, w: 600, h: 500 }
  assert.equal(primaryIndex([small, big], 1280, 720), 1)
  assert.equal(primaryIndex([], 1280, 720), -1)
})

test('hint is relative, padded and clipped to the frame', () => {
  const hint = toHint({ x: 0, y: 360, w: 640, h: 360, cls: 7, score: 0.9, candidates: [] }, 1280, 720)
  assert.deepEqual([hint.x, hint.y, hint.width, hint.height].map(v => Math.round(v * 100) / 100), [0, 0.46, 0.54, 0.54])
  assert.equal(hint.label, '长裤')
  assert.equal(hint.kind, 'BOX')
})

test('a held fist shoots once; it must open before the next shot', () => {
  const trigger = new FistTrigger(300, 200)
  const fist = [{ points: [], gesture: 'Closed_Fist', score: 0.9 }], open = [{ points: [], gesture: 'Open_Palm', score: 0.9 }]
  assert.equal(trigger.update(fist, 0).fired, false)
  assert.equal(trigger.update(fist, 150).progress, 0.5)
  assert.equal(trigger.update(fist, 300).fired, true)
  assert.equal(trigger.update(fist, 900).fired, false) // 一直握着不连拍
  assert.equal(trigger.update(open, 1000).fired, false) // 刚松开不到 200 ms
  assert.equal(trigger.update(open, 1150).fired, false)
  trigger.update(fist, 1200)
  assert.equal(trigger.update(fist, 1500).fired, true)
  assert.equal(new FistTrigger().update([{ points: [], gesture: 'Closed_Fist', score: 0.4 }], 0).progress, 0) // 分数低不算
})
