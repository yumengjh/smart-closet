<script setup lang="ts">
import { computed } from 'vue'
import MIcon from '../mirror/MIcon.vue'
import type { ShutterIntent } from './stage'

/** ready：取景就绪，快门外圈呼吸发光，提示可以开始（只是提示，不自动开始）。 */
const props = defineProps<{ intent: ShutterIntent; label: string; text?: string; progress?: number; busy?: boolean; ready?: boolean }>()
defineEmits<{ press: [] }>()
const inert = computed(() => props.intent === 'disabled' || props.intent === 'wait' || props.busy)
const spinning = computed(() => props.intent === 'cancel' || props.intent === 'wait' || props.busy)
const ring = computed(() => `${Math.round(Math.min(1, Math.max(0, props.progress ?? 0)) * 360)}deg`)
</script>

<template>
  <button type="button" class="tryon-shutter" :class="[`is-${intent}`, { 'is-spinning': spinning, 'has-progress': progress !== undefined, 'is-ready': ready }]" :style="{ '--ring': ring }" :disabled="inert" :aria-label="label" @click="$emit('press')">
    <span class="shutter-ring" aria-hidden="true"></span>
    <span class="shutter-core" aria-hidden="true">
      <MIcon name="camera" v-if="intent === 'open'" />
      <MIcon name="plus" v-else-if="intent === 'pick'" />
      <MIcon name="close" v-else-if="intent === 'cancel'" />
      <span v-else-if="text" class="shutter-text">{{ text }}</span>
    </span>
  </button>
</template>

<style scoped>
.tryon-shutter {
  --size: 76px;
  position: relative;
  display: grid;
  place-items: center;
  width: var(--size);
  height: var(--size);
  padding: 0;
  color: #17211c;
  background: transparent;
  border: 0;
  box-shadow: none;
  touch-action: manipulation;
}
.tryon-shutter:not(:disabled):hover,
.tryon-shutter:not(:disabled):focus-visible { color: #17211c; background: transparent; }
.tryon-shutter:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.tryon-shutter:disabled { color: #17211c; background: transparent; opacity: .55; }

.shutter-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: #fff;
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
  transition: background .3s ease;
}
.has-progress .shutter-ring { background: conic-gradient(#ff5a4e var(--ring), #ffffff59 0); }
.is-accept.has-progress .shutter-ring { background: conic-gradient(#ffd84d var(--ring), #ffffff59 0); }
.is-spinning .shutter-ring {
  background: conic-gradient(from 0deg, #fff0 10%, #fff 90%);
  animation: shutter-spin 1s linear infinite;
}
/* 连接中：外圈按连接步骤走成进度环，不再只是转圈。 */
@property --ring { syntax: '<angle>'; inherits: true; initial-value: 0deg; }
.tryon-shutter { transition: --ring .6s cubic-bezier(.22, 1, .36, 1); }
.is-cancel.has-progress .shutter-ring { background: conic-gradient(#ffd84d var(--ring), #ffffff40 0); animation: none; }
/* 取景就绪：外圈薄荷绿呼吸，提示可以点开始。 */
.is-ready::before { content: ''; position: absolute; inset: -6px; border-radius: 50%; box-shadow: 0 0 0 2px #ffd84d, 0 0 18px 4px #ffd84d66; animation: shutter-ready 1.8s ease-in-out infinite; pointer-events: none; }

.shutter-core {
  position: absolute;
  inset: 7px;
  display: grid;
  place-items: center;
  font-size: 24px;
  border-radius: 50%;
  background: #fff;
  transition: inset .22s cubic-bezier(.22, 1, .36, 1), border-radius .22s cubic-bezier(.22, 1, .36, 1), background .22s ease, transform .12s ease;
}
.tryon-shutter:not(:disabled):active .shutter-core { transform: scale(.88); }
.shutter-text { font-size: 15px; font-weight: 600; letter-spacing: .04em; }

.is-start .shutter-core,
.is-accept .shutter-core { background: #ffd84d; }
.is-accept .shutter-core { animation: shutter-call 1.1s ease-in-out infinite; }
.is-cancel .shutter-core,
.is-wait .shutter-core { inset: 14px; color: #fff; background: #ffffff33; backdrop-filter: blur(8px); }
.is-record .shutter-core { background: #ff4d42; }
.is-stop-record .shutter-core { inset: 22px; border-radius: 8px; background: #ff4d42; }
.is-disabled .shutter-core { background: #ffffffb3; }

@keyframes shutter-spin { to { transform: rotate(360deg); } }
@keyframes shutter-call { 50% { transform: scale(.9); } }
@keyframes shutter-ready { 50% { opacity: .35; transform: scale(1.06); } }
@media (prefers-reduced-motion: reduce) {
  .shutter-ring, .shutter-core, .is-ready::before { animation: none !important; transition: none !important; }
}
</style>
