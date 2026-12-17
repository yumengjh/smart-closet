<script setup lang="ts">
// 游客版“我的”：注册 / 登录卡片，“这台设备上的记录”（件数与套数、清除），想穿的试搭，以及帮助、意见反馈、关于鱼搭。
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { QuestionCircleOutlined, MessageOutlined, InfoCircleOutlined, RightOutlined, CloseOutlined } from '@ant-design/icons-vue'
import PageTitle from '../shell/PageTitle.vue'
import OutfitCollage from '../today/OutfitCollage.vue'
import { presetGroup } from '../services/presetGroups'
import { formatBuildTime, formatVersion } from '../domain/app-version'
import { webBuild } from '../services/version'
import { LOCAL_NOTE } from './reasons'
import { guestCounts, removeWant } from './local'
import { presetView, roleOfGroup } from './logic'
import { useGuestStore } from './store'

const router = useRouter(); const guest = useGuestStore()
const counts = computed(() => guestCounts(guest.data))
const about = ref(false)
onMounted(() => { guest.reload(); if (guest.data.wants.some(w => w.kind === 'TRY')) void guest.ensureSnapshot() })
const presets = computed(() => new Map((guest.snapshot?.presets ?? []).map(p => [p.id, presetView(p)])))
const tryWants = computed(() => guest.data.wants.flatMap((want, i) => want.kind === 'TRY' ? [{ want, key: i, pieces: want.presetIds.map(id => presets.value.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p)).map(p => ({ id: p.id, role: roleOfGroup(presetGroup(p)), displayUrl: p.thumbUrl })) }] : []))
</script>
<template>
  <PageTitle title="我的" />
  <div class="gm">
    <section class="gm-card gm-auth">
      <h2>欢迎来到鱼搭</h2>
      <p>注册后，衣柜、搭配和上身图都会跟着账号走。</p>
      <div class="gm-auth-actions"><a-button type="primary" @click="guest.openAuth('ME', 'card')">注册 / 登录</a-button></div>
    </section>
    <section class="gm-card">
      <h2>这台设备上的记录</h2>
      <p class="gm-note">{{ LOCAL_NOTE }}</p>
      <p class="gm-count">{{ counts.garments }} 件单品 · {{ counts.outfits + counts.showcase }} 套搭配</p>
      <div v-if="tryWants.length" class="gm-wants">
        <div v-for="item in tryWants" :key="item.key" class="gm-want"><div class="gm-want-art"><OutfitCollage :pieces="item.pieces" title="试搭" :size="320" /></div><a-button size="small" shape="circle" aria-label="移出想穿" @click="guest.save(removeWant(guest.data, item.want))"><CloseOutlined /></a-button></div>
      </div>
      <a-popconfirm title="清除后无法找回，确定吗？" ok-text="清除" cancel-text="取消" :disabled="!guest.hasLocal" @confirm="guest.clear()">
        <a-button :disabled="!guest.hasLocal">清除</a-button>
      </a-popconfirm>
    </section>
    <section class="gm-card gm-list">
      <button type="button" @click="router.push('/help')"><QuestionCircleOutlined /><b>帮助</b><RightOutlined /></button>
      <button type="button" @click="router.push('/feedback?from=/settings')"><MessageOutlined /><b>意见反馈</b><RightOutlined /></button>
      <button type="button" @click="about = true"><InfoCircleOutlined /><b>关于鱼搭</b><RightOutlined /></button>
    </section>
    <a-modal :open="about" title="关于鱼搭" :footer="null" centered :width="360" @cancel="about = false">
      <p>鱼搭，帮你把衣柜和搭配管起来。</p>
      <p class="gm-note">网页版本 {{ formatVersion(webBuild) }} · {{ formatBuildTime(webBuild.builtAt) }}</p>
    </a-modal>
  </div>
</template>
<style scoped>
.gm { display: flex; flex-direction: column; gap: 14px; max-width: 560px; margin: 0 auto; }
.gm-card { padding: 16px; border-radius: 16px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.gm-card h2 { margin: 0; font-size: 17px; font-weight: 650; }
.gm-card p { margin: 4px 0 0; color: var(--muted); font-size: 14px; }
.gm-auth-actions { margin-top: 12px; }
.gm-note { color: var(--muted-subtle); font-size: 12px; }
.gm-count { margin: 10px 0 12px; color: var(--ink) !important; font-size: 16px !important; }
.gm-wants { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
.gm-want { position: relative; }
.gm-want-art { aspect-ratio: 1; border-radius: 12px; background: var(--surface-alt); }
.gm-want .ant-btn { position: absolute; top: 4px; right: 4px; }
.gm-list { padding: 4px 16px; }
.gm-list button { display: flex; align-items: center; gap: 12px; width: 100%; height: 52px; padding: 0; border: 0; border-bottom: 1px solid var(--line); background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.gm-list button:last-child { border-bottom: 0; }
.gm-list b { flex: 1; font-weight: 500; }
</style>
