import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { AVATARS, avatarOf } from '../src/figure/avatars.ts'
import { artOf } from '../src/mirror/art.ts'
import { accountDay } from '../src/domain/account.ts'

test('头像的 key 和顺序与服务端 AccountAvatars 一致', () => {
  assert.equal(AVATARS.map(a => a.key).join(' '), 'crop bob pink twin curl specs bucket beret bun phones long silver')
  for (const a of AVATARS) { assert.ok(a.name); assert.ok(!/undefined|NaN/.test(a.svg), a.key) }
  assert.equal(avatarOf('nope'), undefined); assert.equal(avatarOf(null), undefined)
})

test('抽出人偶零件后，魔镜封面的画面没有变', () => {
  const ids = Array.from({ length: 20 }, (_, i) => `00000000-0000-4000-8000-000000010${301 + i}`)
  const hash = createHash('sha256').update([...ids, 'custom-play'].map(id => artOf(id).svg).join('\n')).digest('hex')
  assert.equal(hash, '36402b8d6a27e9b34c32d01ebc16fa100ff202599b1ccca3636a94aad7bec9dd')
})

test('删除日期只在跨年时带年份', () => {
  const now = new Date(2026, 11, 22).getTime()
  assert.equal(accountDay(new Date(2026, 11, 30).getTime(), now), '12月30日')
  assert.equal(accountDay(new Date(2027, 0, 6).getTime(), now), '2027年1月6日')
})
