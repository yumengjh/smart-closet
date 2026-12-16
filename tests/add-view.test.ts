import test from 'node:test'
import assert from 'node:assert/strict'
import { addView } from '../src/wardrobe/addView.ts'

test('mode query decides multiple and single views', () => {
  assert.equal(addView({ mode: 'multiple', quickEnabled: true }), 'multiple')
  assert.equal(addView({ mode: 'multiple' }), 'multiple')
  assert.equal(addView({ mode: 'single', quickEnabled: true }), 'single')
  assert.equal(addView({ mode: 'single' }), 'single')
})
test('try-on import always goes to single', () => {
  assert.equal(addView({ from: 'tryon', quickEnabled: true }), 'single')
  assert.equal(addView({ from: 'tryon' }), 'single')
  assert.equal(addView({ mode: 'multiple', from: 'tryon', quickEnabled: true }), 'multiple')
})
test('capability decides the default view and unknown shows loading', () => {
  assert.equal(addView({}), 'loading')
  assert.equal(addView({ quickEnabled: true }), 'quick')
  assert.equal(addView({ quickEnabled: false }), 'single')
  assert.equal(addView({ mode: 'unknown', quickEnabled: true }), 'quick')
  assert.equal(addView({ mode: ['single'], quickEnabled: true }), 'quick')
})
