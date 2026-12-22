<script setup lang="ts">
// 账号相关的弹层（自制，不用组件库）：手机贴底，电脑居中。用原生 dialog，焦点圈在里面，Esc 可关。
import { onMounted, ref, watch } from 'vue'

const props = defineProps<{ open: boolean; title: string; busy?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
function sync() {
  if (props.open && !dialog.value?.open) dialog.value?.showModal()
  else if (!props.open && dialog.value?.open) dialog.value.close()
}
watch(() => props.open, sync, { flush: 'post' })
onMounted(sync)
const close = () => { if (!props.busy) emit('close') }
</script>

<template>
  <dialog ref="dialog" class="sheet" :aria-label="title" @cancel.prevent="close" @click.self="close">
    <div v-if="open" class="sheet-body"><h2>{{ title }}</h2><slot /></div>
  </dialog>
</template>

<style scoped>
.sheet { width: min(420px, calc(100vw - 32px)); max-width: none; max-height: calc(100dvh - 48px); margin: auto; padding: 0; overflow-y: auto; border: 0; border-radius: 24px; color: var(--ink); background: var(--surface); }
.sheet::backdrop { background: #0008; }
.sheet-body { padding: 24px 20px 20px; }
.sheet h2 { margin: 0 0 8px; font-size: 20px; font-weight: 650; }
@media (max-width: 640px) {
  .sheet { width: 100vw; margin: auto 0 0; border-radius: 24px 24px 0 0; }
  .sheet-body { padding-bottom: calc(20px + env(safe-area-inset-bottom)); }
}
@media (prefers-reduced-motion: no-preference) {
  .sheet[open] { animation: sheet-in .22s var(--ease-out); }
  @keyframes sheet-in { from { opacity: 0; transform: translateY(24px); } }
}
</style>
