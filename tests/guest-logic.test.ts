import { test } from 'node:test'
import assert from 'node:assert/strict'
import { presetGender, roleOfGroup, tryProblem, tryRequest } from '../src/guest/logic.ts'

test('预设性别口径与试搭请求', () => {
  assert.equal(presetGender('FEMALE'), '女款'); assert.equal(presetGender('男款'), '男款'); assert.equal(presetGender(null), null); assert.equal(presetGender('中性'), null)
  assert.equal(tryProblem(4), 'FEW'); assert.equal(tryProblem(5), null); assert.equal(tryProblem(30), null); assert.equal(tryProblem(31), 'MANY')
  const body = tryRequest('v', ['a'], 'DATE', ['1', '2', '3', '4'], null)
  assert.deepEqual(body, { snapshot: 'v', presetIds: ['a'], occasion: 'DATE', styles: ['1', '2', '3'], sex: null })
})
test('预设拼图位置：配饰与其他放角落', () => {
  assert.equal(roleOfGroup('上装'), 'TOP'); assert.equal(roleOfGroup('鞋'), 'SHOES'); assert.equal(roleOfGroup('包'), 'ACCESSORY')
})
