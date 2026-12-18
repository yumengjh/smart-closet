<script setup lang="ts">
// 游客被拦下的操作（GuestGateError）已经由全局监听弹出注册面板，页面里常见的 message.error(cause.message)
// 不该再叠一条“报错”。这里在 <a-app> 提供的消息接口上加一层过滤：内容正是拦截说明时不显示。只在游客外壳里挂载。
import { onUnmounted } from 'vue'
import { App as AntApp } from 'ant-design-vue'
import { GUEST_GATE_TEXT } from './error'

const { message } = AntApp.useApp()
type Fn = (...args: unknown[]) => unknown
const originals: [string, Fn][] = []
const isGate = (content: unknown) => content === GUEST_GATE_TEXT || (content as { content?: unknown } | null)?.content === GUEST_GATE_TEXT
for (const name of ['error', 'warning', 'info', 'open'] as const) {
  const original = (message as unknown as Record<string, Fn>)[name]
  if (typeof original !== 'function') continue
  try {
    ;(message as unknown as Record<string, Fn>)[name] = (...args: unknown[]) => isGate(args[0]) ? undefined : original.apply(message, args)
    originals.push([name, original])
  } catch { /* 接口被冻结时不过滤：拦截说明是一句友好的话，不会显示成报错 */ }
}
onUnmounted(() => { for (const [name, original] of originals) { try { (message as unknown as Record<string, Fn>)[name] = original } catch { /* 同上 */ } } })
</script>
<template><span hidden></span></template>
