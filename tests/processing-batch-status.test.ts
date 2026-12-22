import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batchEntry } from '../src/domain/waiting.ts'
import type { IntakeBatch } from '../src/services/batches.ts'

function batch(status: string, calls: string[], targets: string[]): IntakeBatch {
  return {
    id: 'batch', status, createdAtMs: 1, channel: 'MULTIPLE', strategy: 'SMART', sources: [],
    calls: calls.map((state, i) => ({ id: String(i), type: 'GENERATE', status: state, startedAtMs: i + 1 })),
    targets: targets.map((state, i) => ({ id: String(i), status: state, ...(state === 'SUCCEEDED' ? { outputUrl: '/result' } : {}) })),
  } as unknown as IntakeBatch
}

test('review batches with finished or unknown calls and leftover queued targets need attention', () => {
  for (const calls of [[], ['SUCCEEDED'], ['FAILED'], ['UNKNOWN']]) {
    const entry = batchEntry(batch('NEEDS_REVIEW', calls, ['SUCCEEDED', 'QUEUED', 'DETECTED']))
    assert.equal(entry.state, 'attention', `calls: ${calls}`)
    assert.match(entry.stage, /检查/)
  }
})

test('active calls take priority over a batch needing review', () => {
  for (const status of ['QUEUED', 'RUNNING', 'CANCEL_REQUESTED']) {
    assert.equal(batchEntry(batch('NEEDS_REVIEW', ['FAILED', status], ['QUEUED'])).state, 'processing')
  }
})

test('a normal queued target without a call remains processing', () => {
  assert.equal(batchEntry(batch('GENERATING', [], ['QUEUED'])).state, 'processing')
  assert.equal(batchEntry(batch('GENERATING', ['SUCCEEDED'], ['RUNNING'])).state, 'processing')
})

test('completed batches remain ready and keep their completed count', () => {
  const entry = batchEntry(batch('COMPLETED', ['SUCCEEDED'], ['SUCCEEDED', 'SUCCEEDED']))
  assert.equal(entry.state, 'ready')
  assert.match(entry.stage, /2 件已有结果/)
})
