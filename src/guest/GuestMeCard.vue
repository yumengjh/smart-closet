<script setup lang="ts">
// “我的”页游客期间的顶部：注册/登录卡片，以及“这台设备上的记录”卡片（含清除）。
// 记录分两类：试搭时挑的单品与搭配（注册后可一键转到账号），以及对示例衣柜做的改动（存搭配、想穿、标签、穿着记录，只在这台设备上）。
import { computed } from 'vue'
import { useGuestStore } from './store'

const guest = useGuestStore()
const counts = computed(() => guest.summary())
const any = computed(() => counts.value.picks + counts.value.tries + counts.value.edits > 0)
</script>
<template>
  <section class="gm-card gm-join">
    <div><strong>欢迎来到鱼搭</strong><p>注册后，衣柜、搭配和上身图都会跟着账号走。</p></div>
    <div class="gm-actions"><a-button type="primary" @click="guest.openAuth('ME', 'card')">注册</a-button><a-button @click="guest.openAuth('ME', 'card')">登录</a-button></div>
  </section>
  <section class="gm-card">
    <div class="gm-head"><strong>这台设备上的记录</strong>
      <a-popconfirm title="清除这台设备上的记录？" ok-text="清除" cancel-text="取消" :disabled="!any" @confirm="guest.clear()"><a-button size="small" :disabled="!any">清除</a-button></a-popconfirm>
    </div>
    <p v-if="!any" class="gm-note">还没有记录。</p>
    <template v-else>
      <p v-if="counts.picks + counts.tries" class="gm-line">试搭里挑的 {{ counts.picks }} 件单品、{{ counts.tries }} 套搭配 <small>注册后可以一键转到账号</small></p>
      <p v-if="counts.edits" class="gm-line">对示例衣柜做的 {{ counts.edits }} 项改动（搭配、想穿、标签、穿着记录）<small>只存在这台设备上，注册后不会转到账号</small></p>
    </template>
  </section>
</template>
<style scoped>
.gm-card { margin-bottom: 14px; padding: 14px 16px; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.gm-join { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.gm-join strong, .gm-head strong { font-size: 16px; font-weight: 650; }
.gm-join p { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
.gm-actions { display: flex; gap: 8px; }
.gm-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.gm-note, .gm-line { margin: 8px 0 0; color: var(--muted-strong); font-size: 13px; }
.gm-line small { display: block; color: var(--muted-subtle); font-size: 12px; }
</style>
