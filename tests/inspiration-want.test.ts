import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer, type ViteDevServer } from 'vite'
import type { wantFromCrop } from '../src/inspiration/wantFromCrop.ts'
import type { savePhoto } from '../src/services/quickIntake.ts'

let server: ViteDevServer
let want: typeof wantFromCrop
let queued: Parameters<typeof savePhoto>[]

before(async () => {
  server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [{
      name: 'local-inspiration-queue',
      enforce: 'pre',
      resolveId(id) { if (id === '../services/quickIntake') return '\0intake-fixture' },
      load(id) {
        if (id === '\0intake-fixture') return `
          export const queued = []
          export async function savePhoto(...args) { queued.push(args) }
          export async function pumpUploads() {}
        `
      },
    }],
  })
  want = (await server.ssrLoadModule('/src/inspiration/wantFromCrop.ts')).wantFromCrop
  queued = (await server.ssrLoadModule('\0intake-fixture')).queued
})
after(async () => { await server?.close() })

const cropImage = () => new Response('crop', { headers: { 'Content-Type': 'image/png' } })

test('叠穿的两张卡各自上传裁图及所选位置、品类和颜色', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => cropImage())
  const outer = { cropUrl: '/api/inspirations/look/crops/0', category: ' 外套 ', primaryColor: ' 黑色 ', cropTarget: { x: 0, y: .03, width: .96, height: .91 } }
  const inner = { cropUrl: '/api/inspirations/look/crops/1', category: '内搭', primaryColor: '白色', cropTarget: { x: .04, y: .08, width: .9, height: .88 } }
  queued.length = 0
  await want('owner', outer)
  await want('owner', inner)

  assert.deepEqual(fetch.mock.calls.map(call => call.arguments), [
    [outer.cropUrl, { credentials: 'include' }], [inner.cropUrl, { credentials: 'include' }],
  ])
  assert.deepEqual(queued.map(([, , mode, , marking, wanted, hint]) => [mode, marking, wanted, hint]), [
    ['BASE_READY', false, true, { kind: 'BOX', ...outer.cropTarget, label: '外套·黑色' }],
    ['BASE_READY', false, true, { kind: 'BOX', ...inner.cropTarget, label: '内搭·白色' }],
  ])
})

test('旧版裁图使用内框，颜色为空时省略分隔符并限制标签长度', async t => {
  t.mock.method(globalThis, 'fetch', async () => cropImage())
  queued.length = 0
  await want('owner', { cropUrl: '/api/inspirations/look/crops/0', category: ` ${'衫'.repeat(41)} `, primaryColor: ' ' })

  const hint = queued[0][6]!
  assert.equal(hint.kind, 'BOX')
  assert.equal(hint.label, '衫'.repeat(40))
  assert.ok(Math.abs(hint.x - .0535714) < 1e-7)
  assert.equal(hint.y, hint.x)
  assert.equal(hint.width, hint.height)
  assert.equal(hint.x + hint.width! + hint.x, 1)
})
