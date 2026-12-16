/**
 * 扫一扫实验页：拍下的照片、握拳判定、骨骼连线。纯函数，方便 node --test。
 */
import { NAMES, type Box } from './garmentDetect.ts'

export type Candidate = { cls: number; label: string; share: number }
export type ShotGarment = Box & { cls: number; score: number; candidates: Candidate[] }
export type Hint = { kind: 'BOX'; x: number; y: number; width: number; height: number; label: string }

/** 跟踪里攒的票 → 最可能的三个品类及占比。 */
export function candidates(votes: number[], top = 3): Candidate[] {
  const total = votes.reduce((sum, v) => sum + Math.max(0, v), 0)
  if (!total) return []
  return votes.map((v, cls) => ({ cls, label: NAMES[cls] ?? '衣物', share: Math.max(0, v) / total })).filter(c => c.share > 0.02).sort((a, b) => b.share - a.share).slice(0, top)
}

/** 默认收哪一件：面积大、离画面中心近的优先。 */
export function primaryIndex(garments: Box[], width: number, height: number) {
  let best = -1, bestValue = -Infinity
  garments.forEach((g, i) => {
    const cx = (g.x + g.w / 2) / width - 0.5, cy = (g.y + g.h / 2) / height - 0.5
    const value = (g.w * g.h) / (width * height) - Math.hypot(cx, cy) * 0.3
    if (value > bestValue) { bestValue = value; best = i }
  })
  return best
}

/** 帧像素框 → 快速添加的相对框；四周各放宽 4%，别切掉袖口、裙摆。 */
export function toHint(g: ShotGarment, width: number, height: number, pad = 0.04): Hint {
  const x0 = Math.max(0, g.x / width - pad), y0 = Math.max(0, g.y / height - pad)
  const x1 = Math.min(1, (g.x + g.w) / width + pad), y1 = Math.min(1, (g.y + g.h) / height + pad)
  return { kind: 'BOX', x: x0, y: y0, width: x1 - x0, height: y1 - y0, label: NAMES[g.cls] ?? '衣物' }
}

export type Hand = { points: { x: number; y: number }[]; gesture: string; score: number }

/**
 * 握拳拍摄：任一只手握拳（分数 ≥ 0.6）连续 hold 毫秒拍一张；拍完要松开过才会拍下一张，握着不放不会连拍。
 * update 返回 0–1 的进度，fired 为 true 的那一次就是该拍了。
 */
export class FistTrigger {
  private start: number | undefined; private armed = true; private lastSeen = -Infinity
  private hold: number; private release: number
  constructor(hold = 350, release = 300) { this.hold = hold; this.release = release }
  update(hands: Hand[], now: number) {
    const fist = hands.some(h => h.gesture === 'Closed_Fist' && h.score >= 0.6)
    if (!fist) {
      if (now - this.lastSeen >= this.release) this.armed = true
      this.start = undefined
      return { progress: 0, fired: false }
    }
    this.lastSeen = now
    if (!this.armed) return { progress: 0, fired: false }
    if (this.start === undefined) this.start = now
    const progress = Math.min(1, (now - this.start) / this.hold)
    if (progress < 1) return { progress, fired: false }
    this.armed = false; this.start = undefined
    return { progress: 1, fired: true }
  }
}

/** MediaPipe 手部 21 点、身体 33 点的连线（与官方 HAND_CONNECTIONS / POSE_CONNECTIONS 一致，免得主线程加载整个库）。 */
export const HAND_LINES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]]
export const POSE_LINES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10], [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19], [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28], [27, 29], [28, 30], [29, 31], [30, 32], [27, 31], [28, 32]]
