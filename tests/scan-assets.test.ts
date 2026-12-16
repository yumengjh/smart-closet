import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { SCAN_ASSETS } from '../src/lab/scanAssets.ts'

const manifest = JSON.parse(readFileSync('scripts/scan-assets.json', 'utf8')) as { dir: string; files: { key: string; file: string; url: string; bytes: number; sha256: string }[] }
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const deploy = readFileSync('.github/workflows/deploy.yml', 'utf8')

test('扫一扫资源清单：每项都有 https 来源与 SHA256，页面里的地址与大小和清单一致', () => {
  for (const f of manifest.files) {
    assert.match(f.sha256, /^[0-9a-f]{64}$/)
    assert.match(f.url, /^https:\/\//)
    const page = SCAN_ASSETS[f.key as keyof typeof SCAN_ASSETS]
    assert.ok(page, `页面缺少 ${f.key}`)
    assert.equal(page.url, `/${manifest.dir}/${f.file}`)
    assert.equal(page.bytes, f.bytes)
  }
  assert.equal(manifest.files.length, Object.keys(SCAN_ASSETS).length)
})

test('识别运行库的版本与 onnxruntime-web 依赖一致（锁死版本，SHA256 才稳定）', () => {
  const version = pkg.dependencies['onnxruntime-web']
  assert.match(version, /^\d+\.\d+\.\d+$/, 'onnxruntime-web 要写死版本')
  const runtime = manifest.files.find(f => f.key === 'runtime')!
  assert.ok(runtime.url.includes(`onnxruntime-web@${version}/`))
  const bundle = 'node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs'
  if (existsSync(bundle)) assert.ok(readFileSync(bundle, 'utf8').includes(runtime.file.split('/').pop()!), '运行库文件名要和 bundle 里引用的一致')
})

test('部署：两次同步都不删 lab-scan/，主机在刷新 CDN 之前自己下载资源', () => {
  assert.equal(deploy.split('--exclude /lab-scan/').length - 1, 2)
  assert.ok(deploy.includes('! -name lab-scan'))
  const fetchAt = deploy.indexOf('- name: Fetch scan models on host'), cdnAt = deploy.indexOf('- name: Refresh CDN cache'), replaceAt = deploy.indexOf('- name: Replace site files')
  assert.ok(replaceAt > 0 && fetchAt > replaceAt && cdnAt > fetchAt)
  assert.ok(deploy.includes('scripts/scan-assets.json'))
})
