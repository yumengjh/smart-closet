import test from 'node:test'
import assert from 'node:assert/strict'
import { outfitTiles } from '../src/tryon/outfitTiles.ts'
const piece = (id: string, role: string, displayUrl: string | null = `/${id}`) => ({ id, role, displayUrl })
test('outfit tiles: main clothes first, one tile each, the rest counted', () => {
  const { shown, more } = outfitTiles([piece('bag', 'BAG'), piece('shoes', 'SHOES'), piece('top', 'TOP'), piece('hat', 'HAT'), piece('pants', 'BOTTOM'), piece('top', 'TOP'), piece('lost', 'OUTER', null)])
  assert.deepEqual(shown.map(p => p.id), ['top', 'pants', 'shoes', 'bag'])
  assert.equal(more, 1)
  assert.deepEqual(outfitTiles([]), { shown: [], more: 0 })
})
