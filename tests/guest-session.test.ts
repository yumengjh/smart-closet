import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GUEST_PATHS, sessionRedirect } from '../src/domain/session.ts'

const ready = { username: 'a', mustChangePassword: false }

test('游客体验开启：没登录可以打开今天、衣柜、试穿、我的、帮助与试搭页，其余照常跳登录', () => {
  for (const path of ['/', '/today', '/wardrobe', '/try', '/try/album', '/settings', '/help', '/start']) assert.equal(sessionRedirect(path, null, true), undefined, path)
  for (const path of ['/add', '/outfits', '/outfits/workspace', '/tasks', '/pending', '/trash', '/garment/1', '/calendar', '/notices', '/welcome', '/admin', '/vip', '/try-on', '/inspirations']) assert.equal(sessionRedirect(path, null, true), '/login', path)
  assert.equal(GUEST_PATHS.length, 8)
})

test('游客体验关闭（含不传第三个参数）：和以前完全一致，什么都跳登录', () => {
  for (const path of ['/', '/today', '/wardrobe', '/try', '/try/album', '/settings', '/help', '/start', '/add']) {
    assert.equal(sessionRedirect(path, null, false), '/login', path)
    assert.equal(sessionRedirect(path, null), '/login', path)
  }
  for (const path of ['/login', '/register', '/forgot', '/feedback']) { assert.equal(sessionRedirect(path, null, false), undefined); assert.equal(sessionRedirect(path, null, true), undefined) }
})

test('已登录：行为不因游客体验改变，只有 /start 回首页', () => {
  for (const path of ['/', '/today', '/wardrobe', '/try', '/settings', '/help', '/add', '/feedback']) assert.equal(sessionRedirect(path, ready, true), undefined, path)
  assert.equal(sessionRedirect('/login', ready, true), '/'); assert.equal(sessionRedirect('/register', ready), '/')
  assert.equal(sessionRedirect('/start', ready, true), '/'); assert.equal(sessionRedirect('/start', ready, false), '/')
  const initial = { username: 'a', mustChangePassword: true }
  assert.equal(sessionRedirect('/start', initial, true), '/settings?firstLogin=1'); assert.equal(sessionRedirect('/settings', initial, true), undefined)
})
