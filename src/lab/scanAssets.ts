/**
 * 扫一扫实验页的本站静态资源（模型、运行库）：带进度下载，入口按模型文件是否部署决定显不显示。
 * 只读本站 public/lab-scan 与 public/tryon-pose 下的文件，不经后端接口。
 */
export const SCAN_ASSETS = {
  runtime: { url: '/lab-scan/ort/ort-wasm-simd-threaded.asyncify.wasm', label: '识别运行库', bytes: 28_747_738 },
  model: { url: '/lab-scan/yolo-df2.onnx', label: '衣物识别模型', bytes: 10_994_299 },
  gesture: { url: '/lab-scan/gesture_recognizer.task', label: '手势模型', bytes: 8_373_440 },
} as const

/** 下载并报告进度；服务器没给长度时用预估大小。浏览器缓存命中时会很快走完。 */
export async function download(url: string, expected: number, onProgress: (loaded: number, total: number) => void) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} 读取失败（${response.status}）`)
  if ((response.headers.get('content-type') || '').includes('text/html')) throw new Error(`${url} 没有部署`)
  const total = Number(response.headers.get('content-length')) || expected
  if (!response.body) { const buffer = new Uint8Array(await response.arrayBuffer()); onProgress(buffer.length, buffer.length); return buffer }
  const reader = response.body.getReader(), parts: Uint8Array[] = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value); loaded += value.length; onProgress(loaded, Math.max(total, loaded))
  }
  const out = new Uint8Array(loaded); let offset = 0
  for (const part of parts) { out.set(part, offset); offset += part.length }
  onProgress(loaded, loaded)
  return out
}

let available: Promise<boolean> | undefined
/** 入口只在模型文件部署了的环境显示（本机跑过 npm run setup:scan；线上默认没有）。 */
export function scanAvailable() {
  return available ||= fetch(SCAN_ASSETS.model.url, { method: 'HEAD' })
    .then(r => r.ok && !(r.headers.get('content-type') || '').includes('text/html'))
    .catch(() => false)
}

export const megabytes = (bytes: number) => `${(bytes / 1048576).toFixed(bytes >= 10 * 1048576 ? 0 : 1)} MB`
