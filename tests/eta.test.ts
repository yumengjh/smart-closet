import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultSeconds, defaultSlow, durationText, etaView, fallbackItem, jobTier, parseEta } from '../src/domain/eta.ts'
import { StartTiming } from '../src/tryon/startTiming.ts'

test('内置默认与服务端一致：做张图 60/120，镜头试穿启动 15/20，慢线为 1.5 倍向上取整', () => {
  for (const kind of ['RENDER_OOTD', 'RENDER_BASELINE', 'CREATION'] as const) {
    assert.equal(defaultSeconds(kind, 'STANDARD'), 60); assert.equal(defaultSeconds(kind, 'PREMIUM'), 120)
  }
  assert.equal(defaultSeconds('REALTIME_START', 'STANDARD'), 15); assert.equal(defaultSeconds('REALTIME_START', 'PREMIUM'), 20)
  assert.equal(defaultSlow(15), 23); assert.equal(defaultSlow(60), 90)
  assert.deepEqual(fallbackItem('REALTIME_START', 'STANDARD'), { kind: 'REALTIME_START', tier: 'STANDARD', seconds: 15, slowSeconds: 23 })
})

test('档位：实际使用优先，其次请求，最后标准', () => {
  assert.equal(jobTier({ tierUsed: 'PREMIUM', tierRequested: 'STANDARD' }), 'PREMIUM')
  assert.equal(jobTier({ tierUsed: null, tierRequested: 'PREMIUM' }), 'PREMIUM')
  assert.equal(jobTier({}), 'STANDARD')
})

test('读取结果：忽略未知项与坏数字，缺 slowSeconds 时补默认', () => {
  const table = parseEta({ items: [
    { kind: 'CREATION', tier: 'STANDARD', seconds: 40, slowSeconds: 70 },
    { kind: 'RENDER_OOTD', tier: 'PREMIUM', seconds: 100 },
    { kind: 'OTHER', tier: 'STANDARD', seconds: 10 }, { kind: 'CREATION', tier: 'PREMIUM', seconds: -1 }, null,
  ] })
  assert.equal(table.size, 2)
  assert.equal(table.get('CREATION:STANDARD')?.slowSeconds, 70)
  assert.equal(table.get('RENDER_OOTD:PREMIUM')?.slowSeconds, 150)
  assert.equal(parseEta(undefined).size, 0)
})

test('时长写法', () => {
  assert.equal(durationText(45), '45 秒'); assert.equal(durationText(60), '1 分钟')
  assert.equal(durationText(125), '2 分 5 秒'); assert.equal(durationText(0), '0 秒')
})

test('倒计时三个阶段，不含进度', () => {
  assert.deepEqual(etaView(0, 10_000, 60, 90), { phase: 'counting', remaining: 50, text: '预计还要约 50 秒' })
  assert.equal(etaView(0, 0, 120, 180).text, '预计还要约 2 分钟')
  assert.deepEqual(etaView(0, 70_000, 60, 90), { phase: 'late', remaining: 0, text: '比平时久一点，还在做' })
  assert.equal(etaView(0, 91_000, 60, 90).phase, 'slow')
  assert.equal(etaView(5_000, 0, 60, 90).phase, 'counting')
})

test('镜头试穿启动每次最多上报一次，排队不算', () => {
  const sent: unknown[] = []; let t = 1000
  const timing = new StartTiming((tier, outcome, ms) => sent.push([tier, outcome, ms]), () => t)
  timing.begin('PREMIUM'); t = 4500; timing.finish('OK'); timing.finish('FAILED'); timing.finish('CANCELLED')
  assert.deepEqual(sent, [['PREMIUM', 'OK', 3500]])
  timing.begin('STANDARD'); timing.discard(); timing.finish('CANCELLED')
  assert.equal(sent.length, 1)
  timing.begin('STANDARD'); t = 5000; timing.finish('CANCELLED')
  assert.deepEqual(sent[1], ['STANDARD', 'CANCELLED', 500])
})
