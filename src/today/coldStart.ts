// “今天”页冷启动：本机读来的卡组要先和服务端的推荐输入指纹核对（server 设计 2026-12-16-今天页推荐本机缓存）。
// 纯逻辑，不碰 DOM 与 Vue，便于单测。核对只多一次很轻的 GET，不发推荐、不写反馈。
import { ApiError } from '../domain/apiError.ts'

export type Verdict = 'same' | 'changed' | 'unknown'

/**
 * 保存的指纹与服务端现在的指纹比较。
 * - 条目没有指纹（旧响应或服务端还没升级）：视为不同，连请求都不发；
 * - 请求失败（离线、5xx）或服务端算不出指纹：unknown，保留旧卡组，不重试。
 */
export async function verifyRestored(saved: string | null | undefined, read: () => Promise<{ freshness: string | null }>): Promise<Verdict> {
  if (!saved) return 'changed'
  try {
    const { freshness } = await read()
    if (!freshness) return 'unknown'
    return freshness === saved ? 'same' : 'changed'
  } catch { return 'unknown' }
}

/** 核对后按结果行事：不同才重算一次，其余都不发完整推荐。 */
export async function settleRestored<D>(saved: string | null | undefined, read: () => Promise<{ freshness: string | null }>, recompute: () => Promise<D>): Promise<{ verdict: Verdict; deck?: D }> {
  const verdict = await verifyRestored(saved, read)
  return verdict === 'changed' ? { verdict, deck: await recompute() } : { verdict }
}

/** 运行已过期（服务端 30 分钟、可能被淘汰或重启）：换一件、解释会收到 410 RECOMMENDATION_EXPIRED。 */
export const isRunExpired = (cause: unknown) => cause instanceof ApiError && (cause.code === 'RECOMMENDATION_EXPIRED' || cause.status === 410)
export const EXPIRED_HINT = '这组搭配放得有点久了，换一批看看'

/** “就穿这套”被服务端拒绝（衣物已不可用、已在别处删除等）时，本机卡组也一并丢弃。 */
export const rejectsDeck = (cause: unknown) => cause instanceof ApiError && [400, 404, 409, 410, 422].includes(cause.status)
