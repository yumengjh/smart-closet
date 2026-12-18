import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

// 请求入口（services/api.ts 的 request、services/platform.ts 的 platformRequest）：游客生效时不发网络请求；登录用户逐字节不变。
const define = { 'import.meta.env.VITE_USE_MOCKS': '"false"', 'import.meta.env.VITE_API_BASE_URL': '""' }
const snapshot = JSON.parse(readFileSync(new URL('../src/guest/__fixtures__/snapshot-v2.json', import.meta.url), 'utf8'))
const bundle = await build({
  stdin: { contents: "export { request } from './src/services/api.ts'; export { platformRequest } from './src/services/platform.ts'; export { setGuestRuntime, guestActive } from './src/guest/runtime.ts'", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', write: false, define,
})
const mod = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'))

test('游客生效：request 与 platformRequest 都由游客数据源回答，不发出任何网络请求', async t => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: unknown) => { calls.push(String(url)); return Response.json({}) })
  mod.setGuestRuntime({ active: true, snapshot, variant: 'FEMALE' })
  try {
    assert.equal((await mod.request('/api/outfits')).length, 2)
    assert.equal((await mod.request('/api/closet/garments?size=2')).items.length, 2)
    assert.equal((await mod.platformRequest('/api/ootd/jobs')).length, 1)
    await assert.rejects(mod.request('/api/closet/garments', { method: 'POST', body: new FormData() }), (e: any) => e.code === 'GUEST_SIGN_UP')
    await assert.rejects(mod.platformRequest('/api/ootd/preparations', 'POST', {}), (e: any) => e.code === 'GUEST_SIGN_UP')
    assert.deepEqual(calls, [])
    // 登录、注册等公开接口照常走网络
    await mod.request('/api/auth/registration')
    assert.deepEqual(calls, ['/api/auth/registration'])
  } finally { mod.setGuestRuntime({ active: false, snapshot: null, variant: null }) }
})

test('登录后（游客数据源关闭）：request 照常走网络，行为不变', async t => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: unknown) => { calls.push(String(url)); return Response.json([{ id: 'real' }]) })
  mod.setGuestRuntime({ active: false, snapshot, variant: 'FEMALE' })
  assert.equal(mod.guestActive(), false)
  const outfits = await mod.request('/api/outfits')
  assert.deepEqual(outfits, [{ id: 'real' }]); assert.deepEqual(calls, ['/api/outfits'])
})
