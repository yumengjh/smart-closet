<script setup lang="ts">
/** 画面上方的一条：正在换、已换、画面停住了。两个镜头页共用，隐藏界面时也显示。 */
import { computed } from 'vue'
import { switchView, type Switching } from './switching'
const props = defineProps<{ state?: Switching; stalled: boolean; now: number }>()
const emit = defineEmits<{ retry: [] }>()
const view = computed(() => switchView(props.state, props.stalled, props.now))
</script>
<template>
  <div class="switch-area" aria-live="polite">
    <Transition name="switch"><div v-if="view" class="switch" :class="view.tone">
      <i aria-hidden="true"></i>
      <p><strong>{{ view.title }}</strong><small>{{ view.note }}</small></p>
      <button v-if="view.retry" type="button" @click="emit('retry')">没变？再换一次</button>
    </div></Transition>
  </div>
</template>
<style scoped>
.switch-area { position: absolute; top: 72px; right: 12px; left: 12px; z-index: 9; display: flex; justify-content: center; pointer-events: none; }
.switch { display: flex; align-items: center; gap: 12px; max-width: min(100%, 440px); padding: 10px 16px; color: #fff; background: #101010d9; border-radius: 16px; }
.switch p { min-width: 0; margin: 0; } .switch strong { display: block; font-size: 16px; line-height: 1.4; font-weight: 600; overflow-wrap: anywhere; } .switch small { font-size: 13px; line-height: 1.4; color: #ddd; }
.switch i { flex: none; width: 20px; height: 20px; border: 3px solid #ffffff40; border-top-color: #ffd84d; border-radius: 50%; animation: switch-spin .8s linear infinite; }
.switch.done i { width: 9px; height: 16px; margin: 0 5px 4px; border: solid #ffd84d; border-width: 0 3px 3px 0; border-radius: 0; transform: rotate(45deg); animation: none; }
.switch.stalled i { border-color: #ffd84d; animation: none; }
.switch button { flex: none; pointer-events: auto; height: 40px; padding: 0 12px; font: inherit; font-size: 14px; font-weight: 600; color: #111; background: #ffd84d; border: 0; border-radius: 12px; }
.switch-enter-active, .switch-leave-active { transition: opacity .18s, transform .18s; } .switch-enter-from, .switch-leave-to { opacity: 0; transform: translateY(-8px); }
@keyframes switch-spin { to { transform: rotate(1turn); } }
@media (max-width: 899px) { .switch-area { top: calc(env(safe-area-inset-top) + 112px); } }
@media (prefers-reduced-motion: reduce) { .switch i { animation-duration: 2.4s; } .switch-enter-active, .switch-leave-active { transition: none; } }
</style>
