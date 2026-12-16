/**
 * 实验：镜头里实时框出衣物（YOLO26s-DeepFashion2，416 输入，端到端无 NMS 输出）。
 * 只在 /lab/scan 用；模型与运行时不进正式构建，见 scripts/setup-scan.mjs。
 * 这里只放纯函数：缩放补边、解码、去重、跟踪，方便 node --test。
 */
export const INPUT = 416
export const NAMES = ['短袖上衣', '长袖上衣', '短袖外套', '长袖外套', '背心', '吊带', '短裤', '长裤', '半身裙', '短袖连衣裙', '长袖连衣裙', '背心裙', '吊带裙'] as const
/** 合并用的大类：上衣、外套、下装、连衣裙。敞开的外套常被拆成几片“外套”，只在同一大类里合并。 */
export const FAMILY = [0, 0, 1, 1, 0, 0, 2, 2, 2, 3, 3, 3, 3]
export type Box = { x: number; y: number; w: number; h: number }
export type Detection = Box & { cls: number; score: number }
export type Track = Detection & { id: number; hits: number; missed: number; since: number; shown: Box; votes: number[] }
/** 屏幕上只写大类：长短袖、上衣与背心这些细分在相邻帧里来回跳，大类稳得多；细分留给识图。 */
const KIND = ['上衣', '上衣', '外套', '外套', '上衣', '上衣', '裤子', '裤子', '半身裙', '连衣裙', '连衣裙', '连衣裙', '连衣裙']
export const kindLabel = (cls: number) => KIND[cls] ?? '衣物'
export type Letterbox = { scale: number; padX: number; padY: number; width: number; height: number }

/** 等比缩到 416 内并居中补灰边，与训练时一致。 */
export function letterbox(width: number, height: number, size = INPUT): Letterbox {
  const scale = size / Math.max(width, height), w = Math.round(width * scale), h = Math.round(height * scale)
  return { scale, padX: Math.floor((size - w) / 2), padY: Math.floor((size - h) / 2), width, height }
}

/** RGBA 像素 → 1×3×416×416 的 0–1 浮点（CHW）。 */
export function toTensor(rgba: Uint8ClampedArray, size = INPUT): Float32Array {
  const area = size * size, out = new Float32Array(area * 3)
  for (let i = 0; i < area; i++) { out[i] = rgba[i * 4] / 255; out[i + area] = rgba[i * 4 + 1] / 255; out[i + area * 2] = rgba[i * 4 + 2] / 255 }
  return out
}

export function iou(a: Box, b: Box) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h)
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0), union = a.w * a.h + b.w * b.h - inter
  return union > 0 ? inter / union : 0
}

/**
 * 输出每行 [x0,y0,x1,y1,score,cls,...32 个掩码系数]（416 坐标），换回原帧像素坐标。
 * 同一处常同时报“长袖上衣”和“长袖外套”，不分类别再去一次重，留分高的。
 */
export function decode(data: Float32Array | number[], stride: number, rows: number, box: Letterbox, minScore = 0.35, overlap = 0.6, merge = true): Detection[] {
  const found: Detection[] = []
  for (let r = 0; r < rows; r++) {
    const o = r * stride, score = data[o + 4]
    if (!(score >= minScore)) continue
    const x0 = clamp((data[o] - box.padX) / box.scale, 0, box.width), y0 = clamp((data[o + 1] - box.padY) / box.scale, 0, box.height)
    const x1 = clamp((data[o + 2] - box.padX) / box.scale, 0, box.width), y1 = clamp((data[o + 3] - box.padY) / box.scale, 0, box.height)
    if (x1 - x0 < 4 || y1 - y0 < 4) continue
    found.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, score, cls: Math.round(data[o + 5]) })
  }
  found.sort((a, b) => b.score - a.score)
  const kept: Detection[] = []
  if (!merge) return found
  for (const d of found) if (kept.every(k => iou(k, d) < overlap)) kept.push(d)
  return mergeParts(kept)
}

/**
 * 同一大类里：小框大半落在大框里就去掉；上下范围大体重合、左右挨得近的几片合成一个框（敞开的外套、两片前襟加袖子）。
 * 合并后的类别与分数取分最高的那片。不同大类（外套里面的 T 恤）不动。
 */
export function mergeParts(list: Detection[], gapRatio = 0.6, verticalRatio = 0.5): Detection[] {
  const out = list.map(d => ({ ...d }))
  let changed = true
  while (changed) {
    changed = false
    outer: for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j]
      if (FAMILY[a.cls] !== FAMILY[b.cls]) continue
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
      const inside = ix * iy / Math.min(a.w * a.h, b.w * b.h)
      const gap = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w)
      const sideBySide = iy / Math.min(a.h, b.h) >= verticalRatio && gap <= gapRatio * Math.max(a.w, b.w)
      if (inside < 0.6 && !sideBySide) continue
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), top = a.score >= b.score ? a : b
      out[i] = { x: x0, y: y0, w: Math.max(a.x + a.w, b.x + b.w) - x0, h: Math.max(a.y + a.h, b.y + b.h) - y0, cls: top.cls, score: top.score }
      out.splice(j, 1); changed = true; break outer
    }
  }
  return out
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const lerpBox = (a: Box, b: Box, t: number): Box => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) })

/**
 * 简单跟踪：按 IoU 贪心配对，框做平滑；连续两帧才显示，丢 6 帧才删，避免闪。
 * 类别跟最近一次分高的走，但同一个框不会因为一帧报错就换编号。
 */
export class Tracker {
  tracks: Track[] = []
  private next = 1
  private smooth: number; private keep: number
  constructor(smooth = 0.55, keep = 6) { this.smooth = smooth; this.keep = keep }
  update(detections: Detection[], now: number) {
    const free = new Set(this.tracks)
    for (const d of detections) {
      let best: Track | undefined, bestIou = 0.25
      for (const t of free) { const v = iou(t, d); if (v > bestIou) { best = t; bestIou = v } }
      if (best) {
        free.delete(best)
        Object.assign(best, lerpBox(best, d, this.smooth))
        // 类别投票：旧票每帧打八折，新的一帧按分数加票；新类要比当前类多出三成票才换，避免来回跳。
        best.votes = best.votes.map(v => v * 0.8); best.votes[d.cls] += d.score
        const lead = best.votes.indexOf(Math.max(...best.votes))
        if (lead !== best.cls && best.votes[lead] > best.votes[best.cls] * 1.3) best.cls = lead
        best.score = lerp(best.score, d.score, 0.5); best.hits++; best.missed = 0
      } else { const votes = new Array(NAMES.length).fill(0); votes[d.cls] = d.score; this.tracks.push({ ...d, id: this.next++, hits: 1, missed: 0, since: now, shown: { x: d.x, y: d.y, w: d.w, h: d.h }, votes }) }
    }
    for (const t of free) t.missed++
    this.tracks = this.tracks.filter(t => t.missed <= this.keep)
  }
  visible() { return this.tracks.filter(t => t.hits >= 2) }
  /** 每次重绘让显示框向目标框靠一点，推理慢时框也是滑过去的。 */
  ease(t = 0.35) { for (const track of this.tracks) track.shown = lerpBox(track.shown, track, t) }
  clear() { this.tracks = [] }
}

/** 视频按 object-fit: cover 铺进容器时，帧坐标 → 容器坐标（前置镜头再左右翻）。 */
export function coverMap(videoW: number, videoH: number, boxW: number, boxH: number, mirror: boolean) {
  const scale = Math.max(boxW / videoW, boxH / videoH), offX = (boxW - videoW * scale) / 2, offY = (boxH - videoH * scale) / 2
  const toView = (b: Box): Box => { const x = b.x * scale + offX; return { x: mirror ? boxW - x - b.w * scale : x, y: b.y * scale + offY, w: b.w * scale, h: b.h * scale } }
  const toFrame = (px: number, py: number) => ({ x: ((mirror ? boxW - px : px) - offX) / scale, y: (py - offY) / scale })
  return { toView, toFrame }
}

/** 点中的框：包含该点的里面最小的那个（嵌套时选里层）。 */
export function pick(tracks: Track[], x: number, y: number) {
  return tracks.filter(t => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h).sort((a, b) => a.w * a.h - b.w * b.h)[0]
}

/** 自动拍：画面里只有一个够大的框，且 1.2 秒里基本没动（与起点 IoU ≥ 0.8）。progress 满 1 即拍。 */
export class Steady {
  private anchor?: Box; private since = 0; private id = 0
  private hold: number; private minArea: number
  constructor(hold = 1200, minArea = 0.06) { this.hold = hold; this.minArea = minArea }
  progress(tracks: Track[], frameArea: number, now: number) {
    const only = tracks.length === 1 ? tracks[0] : undefined
    if (!only || only.w * only.h < frameArea * this.minArea) { this.anchor = undefined; return 0 }
    if (!this.anchor || only.id !== this.id || iou(this.anchor, only) < 0.8) { this.anchor = { x: only.x, y: only.y, w: only.w, h: only.h }; this.since = now; this.id = only.id }
    return Math.min(1, (now - this.since) / this.hold)
  }
  reset() { this.anchor = undefined }
}
