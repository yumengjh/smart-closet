import type { EtaTier } from '../domain/eta'

export type StartOutcome = 'OK' | 'FAILED' | 'CANCELLED'
export type StartReporter = (tier: EtaTier, outcome: StartOutcome, durationMs: number) => void

/**
 * 镜头试穿“点开始 → 首帧”的计时：每次启动最多上报一次（成功、失败或取消），
 * 上报内容只有档位、结果和毫秒数（server 设计 2026-12-03-等待时间预估 3.2）。
 */
export class StartTiming {
  private pending: { tier: EtaTier; at: number } | undefined
  private readonly report: StartReporter
  private readonly clock: () => number
  constructor(report: StartReporter, clock: () => number = Date.now) { this.report = report; this.clock = clock }
  /** 创建会话请求发出时调用；上一次没结束的启动不再上报。 */
  begin(tier: EtaTier): number { const at = this.clock(); this.pending = { tier, at }; return at }
  /** 进了排队：排队时间不算启动耗时，轮到后点开始会重新计时。 */
  discard() { this.pending = undefined }
  get active() { return this.pending !== undefined }
  finish(outcome: StartOutcome) {
    const current = this.pending
    if (!current) return
    this.pending = undefined
    this.report(current.tier, outcome, this.clock() - current.at)
  }
}
