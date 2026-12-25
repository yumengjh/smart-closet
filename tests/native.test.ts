import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { APP_UPDATE_REQUIRED, CLIENT_HEADER, cacheFileName, clientHeaderValue, clientVersion, isShareCancel, isUpdateRequired } from '../src/domain/native-client.ts'
import { closeTopBackLayer, hasBackLayer, pushBackLayer } from '../src/domain/back-layers.ts'
import { keyboardTracker } from '../src/domain/native-keyboard.ts'
import { ROOT_PATHS, backAction, isAdminPath } from '../src/domain/native-routes.ts'

const root = new URL('..', import.meta.url).pathname
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const read0 = (path: string) => readFileSync(path, 'utf8')
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(ts|vue|js|mjs|tsx)$/.test(name) ? [path] : []
  })
}

test('守护：除 src/services/native.ts 外，前端源码都不 import @capacitor/*（N4）', () => {
  const offenders = sourceFiles(join(root, 'src'))
    .map(path => relative(root, path))
    .filter(path => path !== join('src', 'services', 'native.ts') && /(?:from\s+|import\s*\(\s*|import\s+)['"]@capacitor\//.test(read(path)))
  assert.deepEqual(offenders, [])
})

test('守护：native.ts 的插件只按需动态加载，不在顶层静态 import（网页构建不带 Capacitor，N5）', () => {
  const source = read('src/services/native.ts')
  assert.equal(/^\s*import\s[^(]*['"]@capacitor\//m.test(source), false)
  assert.match(source, /const NATIVE_BUILD = import\.meta\.env\.VITE_NATIVE === 'true'/)
})

test('守护：请求出口 clientFetch.ts 不判断平台、不读 import.meta.env，测试可以直接打包', () => {
  const source = read('src/services/clientFetch.ts')
  assert.equal(source.includes('import.meta.env'), false)
  assert.equal(source.includes('@capacitor/'), false)
})

test('守护：capacitor.config.ts 关闭 CapacitorHttp（助手流式回复依赖 WebView 自己的 fetch）', () => {
  const source = read('capacitor.config.ts')
  assert.match(source, /CapacitorHttp:\s*\{\s*enabled:\s*false\s*\}/)
  assert.equal(/CapacitorHttp:\s*\{[^}]*enabled:\s*true/.test(source), false)
  assert.match(source, /CapacitorCookies:\s*\{\s*enabled:\s*true\s*\}/)
  assert.match(source, /appId:\s*'com\.smartcloset\.yuda'/)
  assert.match(source, /webDir:\s*'dist'/)
  assert.match(source, /androidScheme:\s*'https'/)
  assert.match(source, /limitsNavigationsToAppBoundDomains:\s*true/)
  assert.match(source, /CLOSET_APP_HOSTNAME/)
  assert.equal(/\burl:\s*['"]/.test(source), false, '网页资源打进安装包，不用 server.url 远程加载（N3）')
})

test('守护：所有直接发往后端的 fetch 都经 clientFetch（原生应用要带 X-Closet-Client）', () => {
  // 允许直接 fetch 的只有 clientFetch、network 的默认实现和姿态、手势模型的本地文件（扫一扫实验页）。
  const allowed = new Set(['src/services/clientFetch.ts', 'src/domain/network.ts', 'src/tryon/pose/worker.ts', 'src/lab/scanVision.worker.ts', 'src/lab/scanAssets.ts'])
  const offenders = sourceFiles(join(root, 'src')).map(path => relative(root, path).split('\\').join('/'))
    .filter(path => !allowed.has(path) && /(?<![\w.])fetch\(|(?<![\w.])fetchWithRetry\(/.test(read(path)))
  assert.deepEqual(offenders, [])
})

test('版本号：取数字部分，与服务端 AppClientGate 的格式一致', () => {
  assert.equal(clientVersion('1.4.0'), '1.4.0')
  assert.equal(clientVersion('v1.4.0'), '1.4.0')
  assert.equal(clientVersion('1.4.0-rc.1'), '1.4.0')
  assert.equal(clientVersion(' 2.0.1 '), '2.0.1')
  assert.equal(clientVersion('2.0'), undefined)
  assert.equal(clientVersion('3'), undefined)
  assert.equal(clientVersion('1.2.3.4'), undefined)
  assert.equal(clientVersion('1234567890.0.0'), undefined)
  assert.equal(clientVersion('dev'), undefined)
  assert.equal(clientVersion(''), undefined)
  assert.equal(clientVersion(undefined), undefined)
})

test('请求头：只有 ios 与 android 带，格式为 平台/版本', () => {
  assert.equal(CLIENT_HEADER, 'X-Closet-Client')
  assert.equal(clientHeaderValue('ios', '1.4.0'), 'ios/1.4.0')
  assert.equal(clientHeaderValue('android', 'v0.1.0'), 'android/0.1.0')
  assert.equal(clientHeaderValue('web', '1.4.0'), undefined)
  assert.equal(clientHeaderValue(undefined, '1.4.0'), undefined)
  assert.equal(clientHeaderValue('ios', 'unknown'), undefined)
  // 与服务端 AppClientGate 的正则一致：(?:ios|android)/[0-9]+(?:\.[0-9]+){2}
  const server = /^(?:ios|android)\/[0-9]+(?:\.[0-9]+){2}$/
  for (const version of ['0.1.0', 'v12.3.4', '1.0.0-beta']) assert.match(clientHeaderValue('android', version)!, server)
})

test('426 只有带 APP_UPDATE_REQUIRED 才算版本过低', () => {
  assert.equal(isUpdateRequired(426, APP_UPDATE_REQUIRED), true)
  assert.equal(isUpdateRequired(426, 'OTHER'), false)
  assert.equal(isUpdateRequired(426, undefined), false)
  assert.equal(isUpdateRequired(400, APP_UPDATE_REQUIRED), false)
})

test('返回键：先关弹层，再后退，根页面退到后台，没有记录回到今天', () => {
  assert.equal(backAction({ overlayOpen: true, path: '/today', canGoBack: true }), 'close-overlay')
  assert.equal(backAction({ overlayOpen: true, path: '/garment/1', canGoBack: false }), 'close-overlay')
  for (const path of ROOT_PATHS) assert.equal(backAction({ overlayOpen: false, path, canGoBack: true }), 'minimize')
  assert.equal(backAction({ overlayOpen: false, path: '/', canGoBack: false }), 'minimize')
  assert.equal(backAction({ overlayOpen: false, path: '/garment/1', canGoBack: true }), 'back')
  assert.equal(backAction({ overlayOpen: false, path: '/try/album', canGoBack: true }), 'back')
  assert.equal(backAction({ overlayOpen: false, path: '/garment/1', canGoBack: false }), 'home')
})

test('返回键：后登记的状态先收，撤销登记后不再拦返回', () => {
  const closed: string[] = []
  const releaseA = pushBackLayer(() => { closed.push('a'); releaseA() })
  const releaseB = pushBackLayer(() => { closed.push('b'); releaseB() })
  assert.equal(closeTopBackLayer(), true); assert.equal(closeTopBackLayer(), true)
  assert.deepEqual(closed, ['b', 'a'])
  releaseB()
  assert.equal(hasBackLayer(), false); assert.equal(closeTopBackLayer(), false)
})

test('守护：返回键认得的自制弹层类名都还在源码里，改名要同步 native.ts', () => {
  const list = /const OVERLAYS = '([^']+)'/.exec(read('src/services/native.ts'))![1].split(', ')
  const sources = sourceFiles(join(root, 'src')).filter(path => path.endsWith('.vue')).map(read0).join('\n')
  for (const selector of list.filter(s => !s.startsWith('.ant-'))) {
    const pattern = selector === 'dialog[open]' ? /<dialog\b/ : selector[0] === '#' ? new RegExp(`id="${selector.slice(1)}"`) : new RegExp(`class="${selector.slice(1)}[ "]`)
    assert.match(sources, pattern, selector)
  }
})

test('软键盘：正在输入且同宽度下明显变矮才算，转屏不算', () => {
  const opened = keyboardTracker()
  assert.equal(opened({ width: 400, height: 860 }, true), false)
  assert.equal(opened({ width: 400, height: 520 }, true), true)
  assert.equal(opened({ width: 400, height: 520 }, false), false)
  assert.equal(opened({ width: 860, height: 380 }, true), false)
  assert.equal(opened({ width: 400, height: 800 }, true), false)
})

test('管理后台路径：/admin 与其子页面', () => {
  assert.equal(isAdminPath('/admin'), true)
  assert.equal(isAdminPath('/admin/users'), true)
  assert.equal(isAdminPath('/administrator'), false)
  assert.equal(isAdminPath('/settings'), false)
})

test('分享用的缓存文件名去掉路径与非法字符、保留扩展名', () => {
  assert.equal(cacheFileName('鱼搭穿搭.png'), '鱼搭穿搭.png')
  assert.equal(cacheFileName('../a/b:c.png'), '_a_b_c.png')
  assert.equal(cacheFileName(''), 'yuda.png')
  const long = cacheFileName(`${'长'.repeat(120)}.png`)
  assert.equal(long.length, 80)
  assert.ok(long.endsWith('.png'))
})

test('系统分享面板里点取消不算失败', () => {
  assert.equal(isShareCancel(new Error('Share canceled')), true)
  assert.equal(isShareCancel(Object.assign(new Error('x'), { name: 'AbortError' })), true)
  assert.equal(isShareCancel(new Error('File not found')), false)
  assert.equal(isShareCancel(undefined), false)
})
