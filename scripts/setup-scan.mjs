import { copyFile, mkdir, readFile, rm, stat } from 'node:fs/promises'

// 实验页 /lab/scan 的本地准备（不进 prebuild、不进正式包）：
// 模型许可不清（Ultralytics AGPL + DeepFashion2 非商用），只做比赛演示与效果实验，文件放在被忽略的 public/lab-scan/。
// 模型路径用 CLOSET_SCAN_MODEL 指定，默认取后端仓库的分割实验目录；不联网下载。
const root = new URL('../public/lab-scan/', import.meta.url)
const model = process.env.CLOSET_SCAN_MODEL || new URL('../../../smart-closet-server/.local/seg-exp-20261216/models/yolo/best.onnx', import.meta.url).pathname
await mkdir(new URL('ort/', root), { recursive: true })
await stat(model).catch(() => { throw new Error(`找不到模型 ${model}，用 CLOSET_SCAN_MODEL 指定 best.onnx 的路径`) })
await copyFile(model, new URL('yolo-df2.onnx', root))
// 只带 onnxruntime-web/webgpu 实际加载的 .wasm（1.31 起是 asyncify 版，WebGPU 与 WASM 共用；胶水脚本已在 bundle 里）。名字从包里读，换版本不会拷错；页面里的文件名要同步。
const ort = new URL('../node_modules/onnxruntime-web/dist/', import.meta.url)
const bundle = await readFile(new URL('ort.webgpu.bundle.min.mjs', ort), 'utf8')
const files = [...new Set(bundle.match(/ort-wasm-simd-threaded[a-z.]*\.wasm/g) || [])]
if (!files.length) throw new Error('onnxruntime-web 里找不到运行时文件名')
await rm(new URL('ort/', root), { recursive: true, force: true }); await mkdir(new URL('ort/', root), { recursive: true })
for (const file of files) await copyFile(new URL(file, ort), new URL(`ort/${file}`, root))
console.log('lab-scan ready: public/lab-scan/yolo-df2.onnx + ort/')
