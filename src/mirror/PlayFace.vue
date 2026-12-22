<script setup lang="ts">
/** 一个玩法的封面：后台上传过就用图片，否则用自带插画。thumb 时插画只取变的那样东西。 */
import { computed } from 'vue'
import { mediaUrl } from '../services/urls'
import { artOf, thumbOf } from './art'
import type { Play } from './plays'
const props = defineProps<{ play: Play; thumb?: boolean }>()
const url = computed(() => props.thumb ? props.play.thumbUrl : props.play.coverUrl)
const drawing = computed(() => props.thumb ? thumbOf(props.play.id) : { box: '0 0 300 400', svg: artOf(props.play.id).svg })
</script>
<template>
  <img v-if="url" class="play-face" :src="mediaUrl(url)" alt="" draggable="false" />
  <!-- v-html 的内容是 art.ts 里的常量，不含任何用户输入。 -->
  <svg v-else class="play-face" aria-hidden="true" :viewBox="drawing.box" :preserveAspectRatio="thumb ? 'xMidYMid slice' : 'xMidYMax slice'" v-html="drawing.svg" />
</template>
<style scoped>
.play-face { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; user-select: none; }
</style>
