import { computed, ref, watch, type Ref } from 'vue'
import { activeCloset } from '../services/activeCloset'
import { closetApi } from '../services/api'
import { inspirationApi, type Inspiration, type InspirationItem, type InspirationSplit } from '../services/inspirations'
import { createUuid } from '../domain/id'
import { CLOTHING_ROLES } from './labels'

export const SPLIT_MIN = 2
export const SPLIT_MAX = 8

/**
 * 整套收下（设计 2026-12-02 第四节）：勾选模式的状态。默认勾衣服（含鞋），配饰不勾；
 * 复刻开关开着时，已拥有里“很像”的衣物默认复用。没有小图又没有可复用衣物的件不能选。零模型调用。
 */
export function useSplit(item: Ref<Inspiration | null>, replicaEnabled: Ref<boolean>) {
  const active = ref(false)
  const selected = ref(new Set<number>())
  const reuse = ref(new Map<number, string>())
  /** 每件“很像”的已有衣物（只在复刻开关开着时请求）。 */
  const similar = ref(new Map<number, { garmentId: string; name: string }>())
  const wanted = ref(true)
  const submitting = ref(false)
  /** 同一次提交的重试沿用同一个键；改了勾选、复用或收进哪里就换新的，免得服务端判为内容冲突。 */
  let key = ''
  watch(wanted, () => { key = '' })

  const pieces = computed<InspirationItem[]>(() => item.value?.analysis?.items || [])
  const withCrop = computed(() => pieces.value.filter(piece => !!piece.cropUrl))
  /** 至少 2 件有小图才出现入口。 */
  const available = computed(() => withCrop.value.length >= SPLIT_MIN)
  const selectable = (piece: InspirationItem) => !!piece.cropUrl || similar.value.has(piece.index)
  const reusedCount = computed(() => [...selected.value].filter(index => reuse.value.has(index)).length)
  const freshCount = computed(() => selected.value.size - reusedCount.value)
  const count = computed(() => selected.value.size)

  async function enter() {
    if (!item.value || !available.value) return
    similar.value = new Map(); reuse.value = new Map(); key = ''
    if (replicaEnabled.value) {
      try {
        const found = await inspirationApi.matches(item.value.id)
        const closet = new Map((await activeCloset().catch(() => [])).map(garment => [garment.id, garment]))
        const used = new Set<string>()
        const next = new Map<number, { garmentId: string; name: string }>()
        for (const row of found.items) {
          const best = row.owned.find(match => match.grade === 'VERY_CLOSE' && !used.has(match.garmentId))
          if (!best) continue
          used.add(best.garmentId)
          const garment = closet.get(best.garmentId) ?? await closetApi.detail(best.garmentId).catch(() => undefined)
          next.set(row.index, { garmentId: best.garmentId, name: garment?.name || garment?.category?.[0] || '衣服' })
        }
        similar.value = next; reuse.value = new Map([...next].map(([index, value]) => [index, value.garmentId]))
      } catch { /* 拿不到匹配就一律收新的 */ }
    }
    selected.value = new Set(pieces.value.filter(piece => CLOTHING_ROLES.has(piece.role) && selectable(piece)).slice(0, SPLIT_MAX).map(piece => piece.index))
    active.value = true
  }
  function leave() { active.value = false; selected.value = new Set() }
  /** 返回 false 表示已满 8 件。 */
  function toggle(piece: InspirationItem): boolean {
    if (!selectable(piece)) return true
    const next = new Set(selected.value)
    if (next.has(piece.index)) next.delete(piece.index)
    else { if (next.size >= SPLIT_MAX) return false; next.add(piece.index) }
    selected.value = next; key = ''; return true
  }
  function setReuse(index: number, on: boolean) {
    const next = new Map(reuse.value)
    const found = similar.value.get(index)
    if (on && found) next.set(index, found.garmentId); else next.delete(index)
    reuse.value = next; key = ''
  }

  async function quotaLine() {
    try { const quota = await closetApi.quota(); return `今天还剩 ${Math.max(0, quota.limit - quota.used)} 次。` } catch { return '' }
  }
  async function submit(): Promise<InspirationSplit> {
    if (!item.value) throw new Error('这张图没有打开。')
    const body = {
      items: [...selected.value].sort((a, b) => a - b).map(index => reuse.value.has(index) ? { index, reuseGarmentId: reuse.value.get(index) } : { index }),
      wanted: wanted.value,
    }
    key ||= createUuid()
    submitting.value = true
    try { const result = await inspirationApi.split(item.value.id, body, key); key = ''; return result }
    finally { submitting.value = false }
  }
  return { active, selected, reuse, similar, wanted, submitting, available, selectable, count, freshCount, reusedCount, enter, leave, toggle, setReuse, quotaLine, submit }
}
