<script setup lang="ts">
// 做张图 / 镜头试穿等待提示：按种类与档位取预估，再交给 EtaHint 倒计时。
import { computed } from 'vue'
import EtaHint from './EtaHint.vue'
import { estimateFor } from '../../services/eta'
import type { EtaKind, EtaTier } from '../../domain/eta'

const props = defineProps<{ kind: EtaKind; tier: EtaTier; startedAt: number; slowText: string }>()
const eta = computed(() => estimateFor(props.kind, props.tier))
</script>

<template><EtaHint :started-at="startedAt" :seconds="eta.seconds" :slow-seconds="eta.slowSeconds" :slow-text="slowText" /></template>
