import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'

// 实验页 /lab/scan 的本地准备（不进 prebuild、不进正式包），文件都放在被忽略的 public/lab-scan/：
// - yolo-df2.onnx：许可不清（Ultralytics AGPL + DeepFashion2 非商用），只做比赛演示与效果实验。
//   路径用 CLOSET_SCAN_MODEL 指定，默认取后端仓库的分割实验目录；不联网下载。
// - ort/：onnxruntime-web/webgpu 实际加载的 .wasm（胶水脚本在 bundle 里）。
// - gesture_recognizer.task：MediaPipe 手势模型（Apache-2.0），握拳拍摄与手部骨骼；缺了才下载一次。
// - 身体骨骼复用实时试穿的 public/tryon-pose（npm run setup:pose）。
const root = new URL('../public/lab-scan/', import.meta.url)
const experiment = 'smart-closet-server/.local/seg-exp-20261216/models/yolo/best.onnx'
// 默认找后端仓库的实验目录：主目录时与前端仓库同级，工作树（wt/xxx）时再上一级。
const guesses = [`../../${experiment}`, `../../../${experiment}`].map(path => new URL(path, import.meta.url).pathname)
const model = process.env.CLOSET_SCAN_MODEL || (await Promise.all(guesses.map(path => stat(path).then(() => path, () => null)))).find(Boolean) || guesses[0]
await mkdir(root, { recursive: true })
await stat(model).catch(() => { throw new Error(`找不到模型 ${model}，用 CLOSET_SCAN_MODEL 指定 best.onnx 的路径`) })
await copyFile(model, new URL('yolo-df2.onnx', root))

const ort = new URL('../node_modules/onnxruntime-web/dist/', import.meta.url)
const bundle = await readFile(new URL('ort.webgpu.bundle.min.mjs', ort), 'utf8')
const files = [...new Set(bundle.match(/ort-wasm-simd-threaded[a-z.]*\.wasm/g) || [])]
if (!files.length) throw new Error('onnxruntime-web 里找不到运行时文件名')
await rm(new URL('ort/', root), { recursive: true, force: true }); await mkdir(new URL('ort/', root), { recursive: true })
for (const file of files) await copyFile(new URL(file, ort), new URL(`ort/${file}`, root))

const gesture = new URL('gesture_recognizer.task', root)
if (!(await stat(gesture).catch(() => null))) {
  if (process.env.CLOSET_POSE_OFFLINE === '1') throw new Error('gesture_recognizer.task 缺失且禁止下载')
  const response = await fetch('https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task')
  if (!response.ok) throw new Error(`手势模型下载失败：${response.status}`)
  await writeFile(gesture, Buffer.from(await response.arrayBuffer()))
}
console.log('lab-scan ready: yolo-df2.onnx, ort/, gesture_recognizer.task')
