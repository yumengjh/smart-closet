<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAnnouncementStore } from './store'
import { actionTarget, type Notice, type NoticeSlot } from './slots'

/** 公告按钮：站内链接用 router.push，外链新窗口打开且 rel="noopener noreferrer"。点击上报“点击”（每次都报）。 */
const props = defineProps<{ notice: Notice; slotKey: NoticeSlot; type?: 'primary' | 'default'; block?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const router = useRouter(), store = useAnnouncementStore()
const target = computed(() => actionTarget(props.notice.action?.url))
const text = computed(() => props.notice.action?.text || '去看看')
function clicked() { store.click(props.notice, props.slotKey) }
function go() { clicked(); emit('done'); if (target.value.kind === 'route') void router.push(target.value.to) }
function external() { clicked(); emit('done') }
</script>
<template>
  <a-button v-if="target.kind === 'route'" :type="type ?? 'primary'" :block="block" @click="go">{{ text }}</a-button>
  <a-button v-else-if="target.kind === 'external'" :type="type ?? 'primary'" :block="block" :href="target.href" target="_blank" rel="noopener noreferrer" @click="external">{{ text }}</a-button>
</template>
