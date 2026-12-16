import test from 'node:test'
import assert from 'node:assert/strict'
import { COUNTDOWN_KEY, createCountdownRunner, nextCountdown, readCountdown, writeCountdown } from '../src/wardrobe/captureCountdown.ts'

function fakeTimers() {
  let fn: (() => void) | undefined
  return { timers: { setInterval: (f: () => void) => { fn = f; return 1 }, clearInterval: () => { fn = undefined } }, tick: () => fn?.(), get running() { return fn !== undefined } }
}

test('off fires immediately', () => {
  const t = fakeTimers(); const runner = createCountdownRunner(t.timers); const log: string[] = []
  runner.start(0, n => log.push(`t${n}`), () => log.push('fire'))
  assert.deepEqual(log, ['fire']); assert.equal(runner.active, false); assert.equal(t.running, false)
})
test('3 seconds fires after three ticks and reports remaining', () => {
  const t = fakeTimers(); const runner = createCountdownRunner(t.timers); const log: string[] = []
  runner.start(3, n => log.push(`t${n}`), () => log.push('fire'))
  assert.deepEqual(log, ['t3']); t.tick(); t.tick(); assert.deepEqual(log, ['t3', 't2', 't1']); assert.equal(runner.active, true)
  t.tick(); assert.deepEqual(log, ['t3', 't2', 't1', 'fire']); assert.equal(runner.active, false); assert.equal(t.running, false)
})
test('cancel stops without firing and the runner can start again', () => {
  const t = fakeTimers(); const runner = createCountdownRunner(t.timers); let fired = 0
  runner.start(3, () => {}, () => fired++); t.tick(); runner.cancel(); t.tick(); t.tick(); t.tick()
  assert.equal(fired, 0); assert.equal(runner.active, false)
  runner.start(3, () => {}, () => fired++); t.tick(); t.tick(); t.tick(); assert.equal(fired, 1)
})
test('settings read, write and cycle', () => {
  const data = new Map<string, string>()
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  assert.equal(readCountdown(storage), 0)
  writeCountdown(10, storage); assert.equal(data.get(COUNTDOWN_KEY), '10'); assert.equal(readCountdown(storage), 10)
  data.set(COUNTDOWN_KEY, '7'); assert.equal(readCountdown(storage), 0)
  assert.deepEqual([0, 3, 10].map(v => nextCountdown(v as 0)), [3, 10, 0])
})
test('throwing or missing storage means off and never throws', () => {
  const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
  assert.equal(readCountdown(broken), 0); assert.doesNotThrow(() => writeCountdown(3, broken)); assert.equal(readCountdown(undefined), 0)
})
