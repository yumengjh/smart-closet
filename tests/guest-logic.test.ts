import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayOfYear, guestBays, presetGender, rotate, startIndex, todayCards, tryProblem, tryRequest } from '../src/guest/logic.ts'
import type { SnapshotGarment, SnapshotVariant } from '../src/guest/types.ts'

const g = (id: string, role: string): SnapshotGarment => ({ id, name: id, role, category: '衬衫', color: '白色', styles: [], seasons: [], thumbUrl: `/t/${id}`, imageUrl: `/m/${id}` })
const variant = (): SnapshotVariant => ({ garments: [g('a', 'TOP'), g('b', 'BOTTOM'), g('c', 'SHOES')], outfits: [], today: { DAILY: [{ id: 't1', garmentIds: ['a', 'b'], highlights: ['x'] }, { id: 't2', garmentIds: ['a', 'zzz'], highlights: [] }, { id: 't3', garmentIds: ['nope'], highlights: [] }, { id: 't4', garmentIds: ['b', 'c'], highlights: [] }] }, renders: [], models: [], creations: [] })

test('今天从第几套开始：一年中的第几天对套数取余，轮一圈不丢', () => {
  assert.equal(dayOfYear(new Date(2026, 0, 1)), 1); assert.equal(dayOfYear(new Date(2026, 11, 31)), 365); assert.equal(dayOfYear(new Date(2028, 11, 31)), 366)
  assert.equal(startIndex(new Date(2026, 0, 10), 4), 2); assert.equal(startIndex(new Date(2026, 0, 10), 0), 0)
  assert.deepEqual(rotate([1, 2, 3, 4], 2), [3, 4, 1, 2]); assert.deepEqual(rotate([1, 2, 3], -1), [3, 1, 2]); assert.deepEqual(rotate([], 3), [])
})
test('快照里的今天 → 卡片：找不到衣物的件跳过，一件都没有的套不出牌，大图用中图', () => {
  const cards = todayCards(variant(), 'DAILY', '日常搭配', new Date(2026, 0, 1))
  assert.equal(cards.length, 3)
  const t2 = cards.find(c => c.key === 't2')!
  assert.deepEqual(t2.garments.map(x => x.id), ['a'])
  assert.equal(cards[0].garments[0].displayUrl.startsWith('/m/'), true)
  assert.deepEqual(todayCards(variant(), 'SPORT', 'x', new Date()), []); assert.deepEqual(todayCards(null, 'DAILY', 'x', new Date()), [])
  // 起始位置随日期换：1 月 1 日从第 2 套开始（1 % 3 = 1 → 第二套）
  assert.equal(cards[0].key, 't2')
})
test('预设性别口径与试搭请求', () => {
  assert.equal(presetGender('FEMALE'), '女款'); assert.equal(presetGender('男款'), '男款'); assert.equal(presetGender(null), null); assert.equal(presetGender('中性'), null)
  assert.equal(tryProblem(4), 'FEW'); assert.equal(tryProblem(5), null); assert.equal(tryProblem(30), null); assert.equal(tryProblem(31), 'MANY')
  const body = tryRequest('v', ['a'], 'DATE', ['1', '2', '3', '4'], null)
  assert.deepEqual(body, { snapshot: 'v', presetIds: ['a'], occasion: 'DATE', styles: ['1', '2', '3'], sex: null })
})
test('衣架隔间按固定顺序，没有的不出', () => {
  assert.deepEqual(guestBays([g('c', 'SHOES'), g('a', 'TOP'), g('x', 'BAG')]).map(b => b.label), ['上装', '鞋', '包与配饰'])
})
