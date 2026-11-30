import { shallowRef } from 'vue'
import { accountIsStale, onAccountChange } from '../domain/accountSession.ts'
import type { RecommendedOutfit, RecommendationView } from './types'

const REUSE_MS = 5 * 60 * 1000
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })
type Entry = { value: unknown; until: number; day: string; localDay: string }
const modes = new Map<string, Map<string, Entry>>()
const pending = new Map<string, Promise<unknown>>()
let revision = 0
const previewRevision = shallowRef(0)

export function recommendationRevision() { return revision }

export function invalidateRecommendations() {
  modes.clear()
  pending.clear()
  revision++
  previewRevision.value++
}
onAccountChange(invalidateRecommendations)

export function recommendationKey(input: object): string {
  return JSON.stringify(input, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value)
}

function modeKey(owner: string, mode: string) { return JSON.stringify([owner, mode]) }

export function getRecommendation<T>(owner: string, mode: string, key: string): T | undefined {
  if (!owner || accountIsStale()) return
  const entries = modes.get(modeKey(owner, mode))
  const entry = entries?.get(key)
  if (!entries || !entry) return
  const now = new Date()
  entries.delete(key)
  if (entry.until <= now.getTime() || entry.day !== DAY.format(now) || entry.localDay !== now.toDateString()) return
  entries.set(key, entry)
  return entry.value as T
}

export function rememberRecommendation<T>(owner: string, mode: string, key: string, value: T, expected = revision) {
  if (!owner || accountIsStale() || expected !== revision) return
  const id = modeKey(owner, mode)
  let entries = modes.get(id)
  if (!entries) { entries = new Map(); modes.set(id, entries) }
  const now = new Date()
  const until = entries.get(key)?.until ?? now.getTime() + REUSE_MS
  entries.delete(key)
  entries.set(key, { value, until, day: DAY.format(now), localDay: now.toDateString() })
  if (entries.size > 3) entries.delete(entries.keys().next().value!)
}

export function forgetRecommendation(owner: string, mode: string, key: string) {
  modes.get(modeKey(owner, mode))?.delete(key)
}

export function fetchRecommendation<T>(owner: string, mode: string, key: string, load: () => Promise<T>): Promise<T> {
  const id = JSON.stringify([owner, mode, key])
  const existing = pending.get(id)
  if (existing) return existing as Promise<T>
  const request = load().finally(() => { if (pending.get(id) === request) pending.delete(id) })
  pending.set(id, request)
  return request
}

export function dailyPreview(owner: string): RecommendedOutfit | undefined {
  void previewRevision.value
  return getRecommendation(owner, 'daily-preview', '')
}
export function rememberDailyPreview(owner: string, outfit: RecommendedOutfit) {
  rememberRecommendation(owner, 'daily-preview', '', outfit)
  previewRevision.value++
}
export function handoffWelcomeRecommendation(owner: string, view: RecommendationView, expected: number) {
  rememberRecommendation(owner, 'welcome-handoff', '', view, expected)
}
export function takeWelcomeRecommendation(owner: string): RecommendationView | undefined {
  const view = getRecommendation<RecommendationView>(owner, 'welcome-handoff', '')
  forgetRecommendation(owner, 'welcome-handoff', '')
  return view
}
