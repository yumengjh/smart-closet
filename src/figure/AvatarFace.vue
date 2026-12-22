<script setup lang="ts">
// 账号头像：按 key 画内置人偶；旧服务端没有头像、或 key 不认识时，显示名字的第一个字。大小由外面定。
import { computed } from 'vue'
import { AVATAR_BOX, avatarOf } from './avatars'

const props = defineProps<{ avatar?: string | null; name?: string | null }>()
const art = computed(() => avatarOf(props.avatar))
</script>

<template>
  <span class="face" aria-hidden="true"><svg v-if="art" :viewBox="AVATAR_BOX" v-html="art.svg" /><template v-else>{{ [...(name || '')][0]?.toUpperCase() }}</template></span>
</template>

<style scoped>
.face { display: inline-grid; flex: none; place-items: center; overflow: hidden; border-radius: 50%; color: var(--action-fg); background: var(--action-bg); font-weight: 600; line-height: 1; }
.face svg { display: block; width: 100%; height: 100%; }
</style>
