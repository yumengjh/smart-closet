import test from 'node:test'
import assert from 'node:assert/strict'
import { neighbor, playTime } from '../src/mirror/plays.ts'
import { artOf, thumbOf } from '../src/mirror/art.ts'

const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
test('mirror: swiping wraps around both ends and survives an unknown play', () => {
  assert.equal(neighbor(items, 'c', 1)?.id, 'a')
  assert.equal(neighbor(items, 'a', -1)?.id, 'c')
  assert.equal(neighbor(items, 'b', 1)?.id, 'c')
  assert.equal(neighbor(items, 'gone', 1)?.id, 'a')
  assert.equal(neighbor([], 'a', 1), undefined)
})
test('mirror: time reads naturally', () => {
  assert.deepEqual([0, 45, 60, 95].map(playTime), ['0 秒', '45 秒', '1 分钟', '1 分 35 秒'])
})
test('mirror: every seeded play has its own drawing, new plays keep a stable colour', () => {
  const seeded = Array.from({ length: 20 }, (_, i) => artOf(`00000000-0000-4000-8000-0000000103${String(i + 1).padStart(2, '0')}`))
  assert.equal(new Set(seeded.map(a => a.svg)).size, 20)
  for (const a of seeded) { assert.match(a.ground, /^#[0-9a-f]{6}$/); assert.doesNotMatch(a.svg, /undefined|NaN/) }
  assert.deepEqual(artOf('3b8f'), artOf('3b8f'))
})
/** 相对亮度对比度：大字与按钮至少 4.5。 */
const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
test('mirror: text is readable on every ground colour', () => {
  for (let i = 1; i <= 20; i++) {
    const { ground, ink } = artOf(`00000000-0000-4000-8000-0000000103${String(i).padStart(2, '0')}`), [hi, lo] = [lum(ground), lum(ink)].sort((a, b) => b - a)
    assert.ok((hi + 0.05) / (lo + 0.05) >= 4.5, `play ${i}`)
  }
})
test('mirror: thumbnails show what changes, not the same head every time', () => {
  const id = (n: number) => `00000000-0000-4000-8000-0000000103${String(n).padStart(2, '0')}`
  const hair = thumbOf(id(1)).box
  for (let n = 7; n <= 20; n++) assert.notEqual(thumbOf(id(n)).box, hair, `play ${n}`)
  for (const n of [15, 16, 17]) assert.notEqual(thumbOf(id(n)).svg, artOf(id(n)).svg)
  assert.equal(thumbOf('new-play').box, hair)
})
