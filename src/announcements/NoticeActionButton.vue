<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import NoticeButton from './NoticeButton.vue'
import { useAnnouncementStore } from './store'
import { actionTarget, type Notice, type NoticeSlot } from './slots'

/** 公告按钮：站内链接用 router.push，外链新窗口打开且 rel="noopener noreferrer"。点击上报“点击”（每次都报）。 */
const props = defineProps<{ notice: Notice; slotKey: NoticeSlot; variant?: 'primary' | 'secondary' | 'text'; size?: 'default' | 'small'; block?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const router = useRouter(), store = useAnnouncementStore()
const target = computed(() => actionTarget(props.notice.action?.url))
const text = computed(() => props.notice.action?.text || '去看看')
function clicked() { store.click(props.notice, props.slotKey) }
function go() { clicked(); emit('done'); if (target.value.kind === 'route') void router.push(target.value.to) }
function external() { clicked(); emit('done') }
</script>
<template>
  <NoticeButton v-if="target.kind === 'route'" :variant="variant" :size="size" :block="block" @click="go">{{ text }}</NoticeButton>
  <NoticeButton v-else-if="target.kind === 'external'" :variant="variant" :size="size" :block="block" :href="target.href" @click="external">{{ text }}</NoticeButton>
</template>
