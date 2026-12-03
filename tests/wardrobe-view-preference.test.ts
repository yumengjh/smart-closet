import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clearLegacyView, compactView, legacyView, sameView } from '../src/wardrobe/viewPreference.ts'

const memory = (entries: Record<string, string>) => {
  const data = new Map(Object.entries(entries))
  return { getItem: (key: string) => data.get(key) ?? null, removeItem: (key: string) => { data.delete(key) }, data }
}

test('defaults and empty values drop out, so equal-looking views compare equal', () => {
  assert.deepEqual(compactView({ sort: 'updated', ownership: 'ALL', category: [], color: [''], imageStyle: '', tag: '' }), {})
  assert.deepEqual(compactView({ sort: 'color', ownership: 'WANTED', season: ['夏'], tag: '通勤' }), { sort: 'color', ownership: 'WANTED', season: ['夏'], tag: '通勤' })
  assert.deepEqual(compactView({ sort: 'price' }), {}, 'an unknown sort is ignored')
  assert.ok(sameView(null, { sort: 'updated', ownership: 'ALL' }))
  assert.ok(!sameView({ category: ['裙子'] }, { category: ['裤子'] }))
})

test('the old per-device sort and ownership tab are read once and then cleared', () => {
  const store = memory({ 'yixu.wardrobe-sort.v1': 'name', 'yuda.wardrobe-ownership.v1': 'OWNED' })
  assert.deepEqual(legacyView(store), { sort: 'name', ownership: 'OWNED' })
  clearLegacyView(store)
  assert.equal(legacyView(store), null)
  assert.equal(legacyView(memory({ 'yixu.wardrobe-sort.v1': 'bogus', 'yuda.wardrobe-ownership.v1': 'ALL' })), null)
  assert.equal(legacyView(undefined), null)
})
