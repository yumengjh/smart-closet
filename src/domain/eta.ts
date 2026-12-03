// 等待时间预估的纯规则（server 设计 2026-12-03-等待时间预估 3.7）：内置默认值、读取结果整理、文案格式。
export type EtaKind = 'RENDER_OOTD' | 'RENDER_BASELINE' | 'CREATION' | 'REALTIME_START'
export type EtaTier = 'STANDARD' | 'PREMIUM'
export type EtaItem = { kind: EtaKind; tier: EtaTier; seconds: number; slowSeconds: number }

const KINDS: EtaKind[] = ['RENDER_OOTD', 'RENDER_BASELINE', 'CREATION', 'REALTIME_START']
const TIERS: EtaTier[] = ['STANDARD', 'PREMIUM']

/** 与服务端一致的默认预估：服务端没数据或接口失败时使用。 */
export function defaultSeconds(kind: EtaKind, tier: EtaTier): number {
  if (kind === 'REALTIME_START') return tier === 'PREMIUM' ? 20 : 15
  return tier === 'PREMIUM' ? 120 : 60
}
/** 比平时慢的界线：缺省为预估的 1.5 倍，向上取整。 */
export const defaultSlow = (seconds: number) => Math.ceil(seconds * 1.5)

export const etaKey = (kind: EtaKind, tier: EtaTier) => `${kind}:${tier}`

export function fallbackItem(kind: EtaKind, tier: EtaTier): EtaItem {
  const seconds = defaultSeconds(kind, tier)
  return { kind, tier, seconds, slowSeconds: defaultSlow(seconds) }
}

/** 档位字段可能为空：以实际使用档位优先，其次请求档位，最后标准。 */
export function jobTier(job: { tierUsed?: string | null; tierRequested?: string | null }): EtaTier {
  const tier = job.tierUsed ?? job.tierRequested
  return tier === 'PREMIUM' ? 'PREMIUM' : 'STANDARD'
}

/** 把接口返回整理成表：只收认识的 kind、tier 与合理数字，其余忽略。 */
export function parseEta(data: unknown): Map<string, EtaItem> {
  const table = new Map<string, EtaItem>()
  const items = (data as { items?: unknown })?.items
  if (!Array.isArray(items)) return table
  for (const raw of items) {
    const item = raw as Partial<EtaItem> | null
    if (!item || !KINDS.includes(item.kind as EtaKind) || !TIERS.includes(item.tier as EtaTier)) continue
    const seconds = Number(item.seconds)
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 3600) continue
    const slow = Number(item.slowSeconds)
    table.set(etaKey(item.kind as EtaKind, item.tier as EtaTier), {
      kind: item.kind as EtaKind, tier: item.tier as EtaTier, seconds: Math.ceil(seconds),
      slowSeconds: Number.isFinite(slow) && slow >= seconds ? Math.ceil(slow) : defaultSlow(Math.ceil(seconds)),
    })
  }
  return table
}

/** 时长的自然写法：不到 1 分钟写“N 秒”，整分钟写“M 分钟”，其余“M 分 S 秒”。 */
export function durationText(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds))
  if (total < 60) return `${total} 秒`
  const minutes = Math.floor(total / 60), rest = total % 60
  return rest === 0 ? `${minutes} 分钟` : `${minutes} 分 ${rest} 秒`
}

export type EtaPhase = 'counting' | 'late' | 'slow'
export type EtaView = { phase: EtaPhase; remaining: number; text: string }
/** 倒计时状态：剩余>0 倒数；用完但没超过 slowSeconds 是“比平时久”；再超过才算慢。不含进度百分比。 */
export function etaView(startedAt: number, now: number, seconds: number, slowSeconds: number): EtaView {
  const elapsed = Math.max(0, (now - startedAt) / 1000)
  const remaining = Math.ceil(seconds - elapsed)
  if (remaining > 0) return { phase: 'counting', remaining, text: `预计还要约 ${durationText(remaining)}` }
  if (elapsed <= slowSeconds) return { phase: 'late', remaining: 0, text: '比平时久一点，还在做' }
  return { phase: 'slow', remaining: 0, text: '' }
}
