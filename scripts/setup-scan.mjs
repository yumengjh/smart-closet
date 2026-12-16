import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

// 扫一扫（server#318）本机准备：按 scripts/scan-assets.json 把识别资源放进被忽略的 public/lab-scan/。
// 线上不走这里：部署时由服务器按同一份清单自己下载（.github/workflows/deploy.yml「Fetch scan models on host」）。
// 每个文件都校验 SHA256；已有且一致就跳过。来源依次是：本机已有的副本（onnxruntime 的 node_modules、
// 后端仓库分割实验目录里的模型，可用 CLOSET_SCAN_MODEL 指定），最后才联网下载。CLOSET_POSE_OFFLINE=1 时禁止下载。
// 身体骨骼复用实时试穿的 public/tryon-pose（npm run setup:pose）。不挂在 prebuild 上，正式构建不带这些文件。
const repo = new URL('../', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('scripts/scan-assets.json', repo), 'utf8'))
const root = new URL(`public/${manifest.dir}/`, repo)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const read = path => readFile(path).catch(() => null)

const experiment = 'smart-closet-server/.local/seg-exp-20261216/models/yolo/best.onnx'
const localCopies = {
  model: [process.env.CLOSET_SCAN_MODEL, `../../${experiment}`, `../../../${experiment}`].filter(Boolean).map(p => p.startsWith('/') ? p : new URL(p, import.meta.url).pathname),
}

for (const asset of manifest.files) {
  const target = new URL(asset.file, root)
  await mkdir(new URL('.', target), { recursive: true })
  if (sha((await read(target)) || Buffer.alloc(0)) === asset.sha256) { console.log(`${asset.file}: present, SHA256 verified`); continue }
  let bytes = null, from = ''
  for (const path of [...(asset.local ? [new URL(asset.local, repo).pathname] : []), ...(localCopies[asset.key] || [])]) {
    const found = await read(path)
    if (found && sha(found) === asset.sha256) { bytes = found; from = path; break }
    if (found && asset.local && path.endsWith(asset.local)) throw new Error(`${asset.local} 的 SHA256 与 scan-assets.json 不一致：升级 onnxruntime-web 后要同步清单里的 url 与 sha256`)
  }
  if (!bytes) {
    if (process.env.CLOSET_POSE_OFFLINE === '1') throw new Error(`${asset.file} 缺失且禁止下载`)
    for (const url of [asset.url, ...(asset.mirrors || [])]) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(600_000) })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const got = Buffer.from(await response.arrayBuffer())
        if (sha(got) !== asset.sha256) throw new Error('SHA256 不一致')
        bytes = got; from = url; break
      } catch (cause) { console.warn(`${asset.file}：${url} 不可用（${cause instanceof Error ? cause.message : cause}），换下一个来源`) }
    }
    if (!bytes) throw new Error(`${asset.file} 所有来源都下载失败`)
  }
  const temp = new URL(`${asset.file}.part`, root)
  await writeFile(temp, bytes); await rename(temp, target)
  console.log(`${asset.file}: ${bytes.length} bytes from ${from}`)
}
await stat(new URL('public/tryon-pose/pose_landmarker_lite.task', repo)).catch(() => console.warn('身体骨骼需要 public/tryon-pose（npm run setup:pose）'))
console.log('lab-scan ready')
