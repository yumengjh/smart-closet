<script setup lang="ts">
/** 百变魔镜与对镜试衣自己的线性图标（这两页不用组件库）。 */
const PATHS = {
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  flip: 'M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2M20 4v4h-4M4 20v-4h4', compare: 'M12 4v16M9 7H4v10h5M15 7h5v10h-5',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4', camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  video: 'M4 7h11v10H4zM15 11l5-3v8l-5-3', stop: 'M7 7h10v10H7z', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', full: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5M8 8h8v8H8z',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', power: 'M12 3v9M6.5 6.5a8 8 0 1 0 11 0', ratio: 'M7 3h10v18H7z',
  wifi: 'M3 9.5a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 16.5a3 3 0 0 1 4 0M12 20h.01', hide: 'M4 4h16v16H4zM4 15h16', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 7.5h.01', more: 'M5 12h.01M12 12h.01M19 12h.01',
  pose: 'M12 3.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM4 9l8 2 8-2M12 11v4l-4 6M12 15l4 6', voice: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  save: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', plus: 'M12 5v14M5 12h14',
} as const
defineProps<{ name: keyof typeof PATHS; size?: number }>()
</script>
<template><svg aria-hidden="true" :width="size ?? 24" :height="size ?? 24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="PATHS[name]" /></svg></template>
