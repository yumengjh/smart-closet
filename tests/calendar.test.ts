import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MonthCache, canBackfill, canGoNext, dateWindow, daysInMonth, groupByDay, monthGrid, monthRange, parseMonth, shiftMonth, sourceLabel, summarize, swipeMonth, todayShanghai,
  type WearLog,
} from '../src/calendar/calendar.ts'

const g = (id: string, status = 'ACTIVE') => ({ id, status, name: id })
const log = (id: string, wornOn: string, garments: ReturnType<typeof g>[], createdAtMs = 1): WearLog => ({
  id, wornOn, garments, outfit: null, occasion: null, note: null, source: 'MANUAL', createdAtMs, updatedAtMs: createdAtMs,
})

test('calendar: the grid starts on Monday and pads to whole weeks', () => {
  const weeks = monthGrid('2026-12')
  assert.equal(weeks.length, 5)
  assert.ok(weeks.every(week => week.length === 7))
  assert.equal(weeks[0]![0]!.date, '2026-11-30')
  assert.equal(weeks[0]![0]!.inMonth, false)
  assert.equal(weeks[0]![1]!.date, '2026-12-01')
  assert.equal(weeks.flat().filter(c => c.inMonth).length, 31)
  assert.equal(weeks.at(-1)![6]!.date, '2027-01-03')
})

test('calendar: a month that starts on Monday needs no leading days, and February has four rows', () => {
  const weeks = monthGrid('2027-02')
  assert.equal(weeks.length, 4)
  assert.equal(weeks[0]![0]!.date, '2027-02-01')
  assert.ok(weeks.flat().every(c => c.inMonth))
})

test('calendar: year boundaries and leap February', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2027-01', -1), '2026-12')
  assert.equal(shiftMonth('2026-01', -13), '2024-12')
  assert.equal(daysInMonth(2028, 2), 29)
  assert.equal(daysInMonth(2027, 2), 28)
  assert.equal(daysInMonth(1900, 2), 28)
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' })
  assert.equal(monthGrid('2027-01')[0]![0]!.date, '2026-12-28')
  assert.equal(parseMonth('2026-13'), null)
  assert.equal(parseMonth('abc'), null)
})

test('calendar: the selectable window is today back one year, never the future', () => {
  assert.deepEqual(dateWindow('2026-12-16'), { min: '2025-12-16', max: '2026-12-16' })
  assert.equal(dateWindow('2028-02-29').min, '2027-02-28')
  assert.equal(canBackfill('2026-12-16', '2026-12-16'), true)
  assert.equal(canBackfill('2026-12-17', '2026-12-16'), false)
  assert.equal(canBackfill('2025-12-16', '2026-12-16'), true)
  assert.equal(canBackfill('2025-12-15', '2026-12-16'), false)
  assert.equal(canGoNext('2026-12', '2026-12-16'), false)
  assert.equal(canGoNext('2026-11', '2026-12-16'), true)
})

test('calendar: today is the Shanghai date even late in UTC evening', () => {
  assert.equal(todayShanghai(new Date('2026-12-15T17:30:00Z')), '2026-12-16')
  assert.equal(todayShanghai(new Date('2026-12-15T15:59:00Z')), '2026-12-15')
})

test('calendar: month summary counts days, top three owned garments and per-garment times', () => {
  const logs = [
    log('a', '2026-12-01', [g('shirt'), g('pants'), g('shirt')]),
    log('b', '2026-12-01', [g('shirt'), g('coat')], 2),
    log('c', '2026-12-03', [g('shirt'), g('pants'), g('old', 'TRASHED'), g('want', 'WANTED'), g('gone', 'GONE')]),
    log('d', '2026-12-05', [g('pants'), g('coat'), g('hat')]),
  ]
  const summary = summarize(logs)
  assert.equal(summary.days, 3)
  assert.deepEqual(summary.perDay, { '2026-12-01': 2, '2026-12-03': 1, '2026-12-05': 1 })
  assert.deepEqual(summary.top.map(item => [item.garment.id, item.count]), [['pants', 3], ['shirt', 3], ['coat', 2]])
  assert.equal(summary.counts['shirt'], 3)
  assert.equal(summary.counts['hat'], 1)
  assert.equal(summarize([]).days, 0)
})

test('calendar: logs of a day stay in creation order', () => {
  const grouped = groupByDay([log('late', '2026-12-02', [g('x')], 9), log('early', '2026-12-02', [g('x')], 3), log('other', '2026-12-01', [g('x')], 5)])
  assert.deepEqual(grouped.get('2026-12-02')!.map(l => l.id), ['early', 'late'])
  assert.deepEqual([...grouped.keys()], ['2026-12-01', '2026-12-02'])
})

test('calendar: sources read in the words of the product', () => {
  assert.equal(sourceLabel({ source: 'TODAY', outfit: null }), '今天推荐')
  assert.equal(sourceLabel({ source: 'OUTFIT', outfit: { id: '1', name: '通勤套' } }), '我的搭配·通勤套')
  assert.equal(sourceLabel({ source: 'OUTFIT', outfit: null }), '我的搭配')
  assert.equal(sourceLabel({ source: 'MANUAL', outfit: null }), '自己挑的')
  assert.equal(sourceLabel({ source: 'AGENT', outfit: null }), '助手记的')
})

test('calendar: swiping needs distance and a mostly horizontal move', () => {
  assert.equal(swipeMonth(-80, 10), 1)
  assert.equal(swipeMonth(80, -10), -1)
  assert.equal(swipeMonth(-30, 0), 0)
  assert.equal(swipeMonth(-80, 70), 0)
})

test('calendar: a write drops the touched month and its neighbours from the cache, nothing else', async () => {
  const cache = new MonthCache<number[]>()
  let calls = 0
  const fetcher = () => async () => { calls++; return [calls] }
  await cache.load('2026-10', fetcher()); await cache.load('2026-11', fetcher()); await cache.load('2026-12', fetcher())
  await cache.load('2026-12', fetcher())
  assert.equal(calls, 3, 'second read of a month is served from memory')
  cache.invalidate('2026-12')
  assert.notEqual(cache.get('2026-10'), undefined)
  assert.equal(cache.get('2026-11'), undefined)
  assert.equal(cache.get('2026-12'), undefined)
  await cache.load('2026-12', fetcher())
  assert.equal(calls, 4)
  cache.clear()
  assert.equal(cache.get('2026-10'), undefined)
})
