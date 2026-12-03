import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GUIDE_KEY, INTRO, TOUR_STEPS, canAutoStart, finishActions, guideSeen, markGuideSeen, placementFor, resolveStep } from '../src/onboarding/tour.ts'

const memory = () => { const map = new Map<string, string>(); return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) } } }

test('guide: tracked per browser, not per account, so a new browser sees it again', () => {
  const store = memory()
  assert.equal(guideSeen(store), false)
  markGuideSeen(store)
  assert.equal(guideSeen(store), true)
  assert.deepEqual([...store.map.keys()], [GUIDE_KEY])
  assert.ok(!GUIDE_KEY.includes(':'), 'no username in the key')
})

test('guide: blocked storage counts as seen so it never pops on every visit', () => {
  const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
  assert.equal(guideSeen(broken), true)
  assert.doesNotThrow(() => markGuideSeen(broken))
  assert.equal(guideSeen(undefined), true)
})

test('guide: never starts over full-screen pages or the admin area', () => {
  for (const path of ['/welcome', '/login', '/register', '/forgot', '/feedback', '/try-on', '/admin', '/admin/users']) assert.equal(canAutoStart(path), false, path)
  for (const path of ['/today', '/wardrobe', '/try', '/settings', '/outfits/1']) assert.equal(canAutoStart(path), true, path)
})

test('guide: walks 搭 → 收 → 找 → 看 → 问 → 我的 over the real pages', () => {
  assert.deepEqual(TOUR_STEPS.map(s => s.id), ['occasion', 'deck', 'add', 'search', 'try', 'assistant', 'me'])
  assert.deepEqual(INTRO.verbs.map(v => v.verb), ['收', '找', '搭', '看'])
  for (const step of TOUR_STEPS) { assert.ok(step.targets.length > 0, step.id); assert.ok(step.description.length <= 90, `${step.id} stays short`) }
})

test('guide: picks the first target on screen and its own wording', () => {
  const deck = TOUR_STEPS.find(s => s.id === 'deck')!
  const empty = resolveStep(deck, sel => sel === '.today-state', false)
  assert.equal(empty.selector, '.today-state'); assert.equal(empty.title, '衣柜还空着')
  const cards = resolveStep(deck, sel => sel === '.cover-actions' || sel === '.today-state', false)
  assert.equal(cards.selector, '.cover-actions'); assert.equal(cards.title, deck.title)
})

test('guide: a missing element falls back to a centred bubble with the default text', () => {
  const assistant = TOUR_STEPS.find(s => s.id === 'assistant')!
  const r = resolveStep(assistant, () => false, false)
  assert.equal(r.selector, null); assert.equal(r.description, assistant.description)
  assert.ok(resolveStep(assistant, () => true, true).description.endsWith('Ctrl K 随时叫它。'), 'desktop gets the shortcut')
})

test('guide: bubble goes above the bottom dock and below the top bar', () => {
  assert.equal(placementFor({ top: 760, bottom: 820 }, 844), 'top')
  assert.equal(placementFor({ top: 8, bottom: 48 }, 844), 'bottom')
})

test('guide: last card sends an empty closet to presets, a filled one to today', () => {
  assert.deepEqual(finishActions(true).map(a => a.key), ['presets', 'add'])
  assert.deepEqual(finishActions(false).map(a => a.key), ['today', 'ask'])
  assert.equal(finishActions(true).filter(a => a.primary).length, 1)
})

test('guide: copy keeps to the product word list', () => {
  const text = JSON.stringify({ INTRO, TOUR_STEPS })
  for (const banned of ['未入柜', '组合台', 'OOTD', '模特', '贴纸', 'AI 额度', '点数', '灵感']) assert.ok(!text.includes(banned), banned)
})
