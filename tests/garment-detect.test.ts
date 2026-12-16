import test from 'node:test'
import assert from 'node:assert/strict'
import { Steady, Tracker, coverMap, decode, iou, letterbox, mergeParts, pick, toTensor } from '../src/lab/garmentDetect.ts'

test('letterbox keeps the aspect ratio and centres the frame', () => {
  const box = letterbox(1280, 720)
  assert.equal(box.scale, 416 / 1280)
  assert.equal(box.padX, 0)
  assert.equal(box.padY, Math.floor((416 - 234) / 2))
})

test('toTensor lays RGBA out as CHW in 0–1', () => {
  const rgba = new Uint8ClampedArray([255, 0, 51, 255, 0, 255, 102, 255, 0, 0, 0, 255, 0, 0, 0, 255])
  const out = toTensor(rgba, 2)
  assert.deepEqual([out[0], out[1], out[4], out[5], out[8], out[9]].map(v => Math.round(v * 10) / 10), [1, 0, 0, 1, 0.2, 0.4])
})

test('decode maps back to frame pixels, drops weak rows and same-place duplicates of another class', () => {
  const box = letterbox(832, 416) // scale 0.5, padY 104
  const stride = 6
  const rows = [
    [100, 154, 200, 254, 0.9, 1], // 长袖上衣
    [102, 156, 202, 256, 0.6, 3], // 同处长袖外套，去掉
    [300, 154, 400, 254, 0.2, 7], // 分太低
    [250, 154, 350, 300, 0.5, 7], // 长裤
  ]
  const found = decode(rows.flat(), stride, rows.length, box)
  assert.equal(found.length, 2)
  assert.deepEqual(found[0], { x: 200, y: 100, w: 200, h: 200, score: 0.9, cls: 1 })
  assert.equal(found[1].cls, 7)
})

test('tracker shows a box from the second frame, smooths it and keeps it through short misses', () => {
  const tracker = new Tracker(0.5, 2)
  tracker.update([{ x: 0, y: 0, w: 100, h: 100, cls: 1, score: 0.9 }], 0)
  assert.equal(tracker.visible().length, 0)
  tracker.update([{ x: 10, y: 0, w: 100, h: 100, cls: 1, score: 0.9 }], 1)
  const [shown] = tracker.visible()
  assert.equal(shown.x, 5)
  const id = shown.id
  tracker.update([], 2); tracker.update([], 3)
  assert.equal(tracker.visible()[0].id, id)
  tracker.update([], 4)
  assert.equal(tracker.tracks.length, 0)
})

test('coverMap round-trips view taps to frame pixels, mirrored for the front camera', () => {
  for (const mirror of [false, true]) {
    const map = coverMap(1280, 720, 400, 400, mirror)
    const view = map.toView({ x: 600, y: 300, w: 100, h: 100 })
    const back = map.toFrame(view.x + view.w / 2, view.y + view.h / 2)
    assert.ok(Math.abs(back.x - 650) < 1e-6 && Math.abs(back.y - 350) < 1e-6)
  }
})

test('pick takes the innermost box under the finger', () => {
  const outer = { x: 0, y: 0, w: 100, h: 100, cls: 3, score: 1, id: 1, hits: 2, missed: 0, since: 0, shown: { x: 0, y: 0, w: 100, h: 100 }, votes: [] }
  const inner = { ...outer, id: 2, x: 20, y: 20, w: 30, h: 30 }
  assert.equal(pick([outer, inner], 30, 30)?.id, 2)
  assert.equal(pick([outer, inner], 90, 90)?.id, 1)
  assert.equal(iou(outer, outer), 1)
})

test('auto capture needs one big, steady box for the whole hold', () => {
  const steady = new Steady(1000, 0.06)
  const t = (x: number, id = 1) => ({ x, y: 0, w: 50, h: 50, cls: 1, score: 1, id, hits: 3, missed: 0, since: 0, shown: { x, y: 0, w: 50, h: 50 }, votes: [] })
  assert.equal(steady.progress([t(0)], 10000, 0), 0)
  assert.equal(steady.progress([t(1)], 10000, 500), 0.5)
  assert.equal(steady.progress([t(30)], 10000, 900), 0) // 动了，重新计时
  assert.equal(steady.progress([t(30), t(0, 2)], 10000, 2000), 0) // 两件不自动拍
  assert.equal(steady.progress([t(30)], 1000000, 3000), 0) // 太小
})

test('an open jacket reported as several pieces becomes one box; the tee inside and the trousers stay apart', () => {
  const d = (x: number, y: number, w: number, h: number, cls: number, score: number) => ({ x, y, w, h, cls, score })
  const merged = mergeParts([
    d(100, 100, 80, 220, 3, 0.8), // 左前襟
    d(240, 105, 80, 215, 3, 0.7), // 右前襟（中间隔着 T 恤）
    d(60, 110, 50, 180, 3, 0.5), // 左袖，挨着左前襟
    d(110, 120, 40, 60, 3, 0.4), // 前襟里的小块
    d(180, 110, 60, 150, 0, 0.6), // 里面的 T 恤
    d(120, 330, 180, 300, 7, 0.9), // 长裤
  ])
  assert.equal(merged.length, 3)
  const jacket = merged.find(m => m.cls === 3)!
  assert.deepEqual([jacket.x, jacket.y, jacket.x + jacket.w, jacket.y + jacket.h, jacket.score], [60, 100, 320, 320, 0.8])
  assert.ok(merged.some(m => m.cls === 0) && merged.some(m => m.cls === 7))
})

test('two garments of one kind far apart are not merged', () => {
  const merged = mergeParts([{ x: 0, y: 0, w: 100, h: 200, cls: 3, score: 0.9 }, { x: 400, y: 0, w: 100, h: 200, cls: 3, score: 0.9 }])
  assert.equal(merged.length, 2)
})

test('one stray frame of another class does not flip the label; a steady change does', () => {
  const tracker = new Tracker(0.5, 6)
  const at = (cls: number, score = 0.8) => [{ x: 0, y: 0, w: 100, h: 100, cls, score }]
  for (let i = 0; i < 4; i++) tracker.update(at(3), i) // 长袖外套
  tracker.update(at(1, 0.9), 4) // 一帧长袖上衣
  assert.equal(tracker.tracks[0].cls, 3)
  for (let i = 5; i < 10; i++) tracker.update(at(1), i)
  assert.equal(tracker.tracks[0].cls, 1)
})
