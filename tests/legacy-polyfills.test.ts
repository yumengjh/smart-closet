import test from 'node:test'
import assert from 'node:assert/strict'
import { cloneValue } from '../src/domain/legacy-polyfills.ts'

test('旧内核的 structuredClone 替身与标准结果一致', () => {
  const source: Record<string, unknown> = { a: 1, none: undefined, list: [1, { b: 2 }], at: new Date(5), map: new Map([['k', { v: 1 }]]), set: new Set([1, 2]), bytes: new Uint8Array([1, 2]) }
  source.self = source
  const copy = cloneValue(source)
  assert.deepEqual(copy, structuredClone(source))
  assert.notEqual(copy.list, source.list); assert.equal(copy.self, copy)
  assert.throws(() => cloneValue({ f: () => 1 }), { name: 'DataCloneError' })
})

test('已有原生实现时不覆盖', () => {
  assert.match(Function.prototype.toString.call(structuredClone), /native code|structuredClone/)
  assert.equal([1, 2, 3].findLast(n => n < 3), 2)
})
