import test from 'node:test'
import assert from 'node:assert/strict'
import postcss from 'postcss'
import { legacyValue, legacyWebviewCss } from '../scripts/legacy-webview-css.ts'

const run = (css: string) => postcss([legacyWebviewCss()]).process(css, { from: undefined }).css.replace(/\s+/g, ' ')

test('旧内核兜底：dvh 换成 vh，color-mix 取占比大的一侧', () => {
  assert.equal(legacyValue('calc(100dvh - var(--x))', 'height'), 'calc(100vh - var(--x))')
  assert.equal(legacyValue('color-mix(in srgb, var(--tint) 12%, var(--surface-alt))', 'background'), 'var(--surface-alt)')
  assert.equal(legacyValue('color-mix(in srgb, var(--paper) 70%, transparent)', 'background'), 'var(--paper)')
  assert.equal(legacyValue('1.5px dashed color-mix(in srgb, var(--muted) 40%, transparent)', 'border'), '1.5px dashed var(--line)')
  assert.equal(legacyValue('radial-gradient(circle, color-mix(in srgb, var(--cloth, var(--line)) 14%, transparent), transparent 62%)', 'background'), 'radial-gradient(circle, transparent, transparent 62%)')
})

test('旧内核兜底：原值放进紧跟其后的 @supports，其他声明不动', () => {
  const out = run('.a { color: red; height: 80dvh } .b { top: 0 }')
  assert.match(out, /\.a \{ color: red; height: 80vh ?\}/)
  assert.match(out, /@supports \(height: 1dvh\) \{ ?\.a \{ ?height: 80dvh ?\} ?\} \.b \{ top: 0 \}/)
})

test('旧内核兜底：关键帧里只留兜底值，不套 @supports', () => {
  const out = run('@keyframes k { 50% { height: 10dvh } }')
  assert.equal(out.includes('@supports'), false); assert.match(out, /height: 10vh/)
})
