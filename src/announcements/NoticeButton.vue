<script setup lang="ts">
import './notice.css'

/** 公告按钮（自制）：primary 黑底、secondary 浅灰底、text 无底。有 href 时是新窗口外链，否则是 button。 */
withDefaults(defineProps<{ variant?: 'primary' | 'secondary' | 'text'; size?: 'default' | 'small'; block?: boolean; href?: string }>(), { variant: 'primary', size: 'default' })
</script>
<template>
  <a v-if="href" class="nbtn" :class="[variant, size, { block }]" :href="href" target="_blank" rel="noopener noreferrer"><slot /></a>
  <button v-else type="button" class="nbtn" :class="[variant, size, { block }]"><slot /></button>
</template>
<style scoped>
.nbtn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; height: 46px; padding: 0 20px; border: 0; border-radius: 14px; font: inherit; font-size: 15px; font-weight: 600; line-height: 1; text-decoration: none; white-space: nowrap; cursor: pointer; transition: transform 120ms var(--notice-out), background-color 120ms; -webkit-tap-highlight-color: transparent; }
.nbtn.small { height: 36px; padding: 0 14px; }
.nbtn.block { display: flex; width: 100%; }
.nbtn:active { transform: scale(.97); }
.nbtn:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
.primary { background: var(--action-bg); color: var(--action-fg); }
.primary:hover { background: var(--action-hover); color: var(--action-fg); }
.secondary { background: var(--surface-alt); color: var(--ink); }
.secondary:hover { background: var(--selection-bg); color: var(--ink); }
.text { background: transparent; color: var(--muted-strong); }
.text:hover { background: var(--surface-alt); color: var(--ink); }
</style>
