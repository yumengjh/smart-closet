<script setup lang="ts">
// 账号页（server 设计 2026-12-22-账号管理完善 第七节）：控件全部自制，不用 Ant Design Vue。
// 首次登录只显示改密码；便携登录和游客进不来（SettingsPage 的 hidden）。
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import '../../account/account.css'
import AccountSheet from '../../account/AccountSheet.vue'
import EmailSheet from '../../account/EmailSheet.vue'
import AvatarFace from '../../figure/AvatarFace.vue'
import { AVATARS } from '../../figure/avatars'
import { analyticsAvailable, analyticsOptOut, setOptOut } from '../../services/analytics'
import { closetApi, type AccountProfile, type AccountSession, type ClosingPreview } from '../../services/api'
import { emailStatus, type EmailStatus, type EmailView } from '../../services/emailAccount'
import { accountDay, accountTime, passwordProblem } from '../../domain/account'
import { useClosetStore } from '../../stores/closet'

const closet = useClosetStore(); const router = useRouter()
const firstLogin = computed(() => Boolean(closet.user?.mustChangePassword))
const sheet = ref<'' | 'avatar' | 'name' | 'email' | 'password' | 'devices' | 'closing'>('')
const busy = ref(false); const error = ref('')
const toast = ref(''); let toastTimer: ReturnType<typeof setTimeout> | undefined
function say(text: string) { toast.value = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.value = '' }, 2600) }
onBeforeUnmount(() => clearTimeout(toastTimer))
const reason = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback
function show(name: typeof sheet.value) { error.value = ''; sheet.value = name }

const profile = ref<AccountProfile>(); const loadError = ref('')
const name = computed(() => profile.value?.displayName || profile.value?.username || '')
const email = ref<EmailStatus | null>(null)
const sessions = ref<AccountSession[]>([]); const sessionsError = ref('')
async function loadProfile() {
  loadError.value = ''
  try { profile.value = await closetApi.profile() } catch (cause) { loadError.value = reason(cause, '账号资料没有加载出来。') }
}
async function loadSessions() {
  sessionsError.value = ''
  try { sessions.value = await closetApi.sessions() } catch (cause) { sessionsError.value = reason(cause, '登录设备没有加载出来。') }
}
onMounted(async () => {
  if (firstLogin.value) return
  void loadProfile(); void loadSessions()
  // 登录接口不带邮箱状态，这里单独读一次 /me；邮件关闭时没有这一行。
  try { email.value = emailStatus(await closetApi.currentUser()) } catch { /* 读不到就不显示 */ }
})

/** 点一下马上换；保存失败换回原来的。 */
async function pickAvatar(key: string) {
  if (!profile.value || busy.value || profile.value.avatar === key) return
  const before = profile.value.avatar
  const put = (value?: string | null) => { if (profile.value) profile.value.avatar = value; if (closet.user) closet.user.avatar = value }
  put(key); busy.value = true; error.value = ''
  try { await closetApi.updateProfile({ avatar: key }) }
  catch (cause) { put(before); error.value = reason(cause, '头像没换成，请稍后再试。') }
  finally { busy.value = false }
}

const nickname = ref('')
function editName() { nickname.value = profile.value?.displayName || ''; show('name') }
async function saveName() {
  if (busy.value) return
  if (/[\x00-\x1f\x7f]/.test(nickname.value)) { error.value = '昵称里有不能用的字符。'; return }
  busy.value = true; error.value = ''
  try {
    profile.value = await closetApi.updateProfile({ displayName: nickname.value.trim() || null })
    if (closet.user) closet.user.displayName = profile.value.displayName
    sheet.value = ''; say('昵称已保存')
  } catch (cause) { error.value = reason(cause, '昵称没保存成功。') }
  finally { busy.value = false }
}
function emailChanged(view: EmailView, text: string) {
  email.value = emailStatus(view)
  if (closet.user) { closet.user.emailBound = view.emailBound; closet.user.emailMasked = view.emailMasked }
  sheet.value = ''; say(text)
}

const password = ref({ current: '', next: '', repeat: '', others: true })
function editPassword() { password.value = { current: '', next: '', repeat: '', others: true }; show('password') }
async function savePassword() {
  if (busy.value) return
  const { current, next, repeat, others } = password.value
  error.value = !firstLogin.value && !current ? '请输入当前密码。' : passwordProblem(next) ? '新' + passwordProblem(next) : next !== repeat ? '两次输入的新密码不一样。' : ''
  if (error.value) return
  busy.value = true
  const first = firstLogin.value
  try {
    await closetApi.changePassword(current, next, others)
    if (closet.user) closet.user.mustChangePassword = false
    if (first) { await router.replace('/'); return }
    sheet.value = ''; say('密码已更新'); void loadSessions()
  } catch (cause) { error.value = reason(cause, '密码没更新成功。') }
  finally { busy.value = false }
}

async function signOut(session?: AccountSession) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    if (session) await closetApi.signOutSession(session.sessionRef); else await closetApi.signOutOtherSessions()
    say(session ? '那台设备已退出' : '其他设备都已退出')
  } catch (cause) { error.value = reason(cause, '没退出成功，请稍后再试。') }
  finally { busy.value = false; await loadSessions() }
}

// 帮助改进鱼搭：统计启用时才显示，管理员不统计所以不显示；开 = 参与。
const showAnalytics = computed(() => analyticsAvailable.value && closet.user?.role !== 'ADMIN')

const preview = ref<ClosingPreview>(); const closingPassword = ref('')
async function openClosing() {
  closingPassword.value = ''; preview.value = undefined; show('closing')
  try { preview.value = await closetApi.closingPreview() } catch (cause) { error.value = reason(cause, '没查到要删除的内容，请关掉再试一次。') }
}
async function closeAccount() {
  if (busy.value) return
  if (!closingPassword.value) { error.value = '请输入当前密码。'; return }
  busy.value = true; error.value = ''
  try { await closetApi.deactivate(closingPassword.value); closet.clearSession(); await router.replace('/login') }
  catch (cause) { error.value = reason(cause, '没有注销成功，请稍后再试。') }
  finally { busy.value = false }
}
</script>

<template>
  <div class="acc">
    <form v-if="firstLogin" class="acc-form first" @submit.prevent="savePassword">
      <label for="acc-first">新密码</label><input id="acc-first" v-model="password.next" class="acc-input" type="password" autocomplete="new-password" />
      <p class="acc-tip">至少 12 个字符</p>
      <label for="acc-first-again">再输一次</label><input id="acc-first-again" v-model="password.repeat" class="acc-input" type="password" autocomplete="new-password" />
      <p v-if="error" class="acc-error" role="alert">{{ error }}</p>
      <button class="acc-main" :disabled="busy">设置密码并开始使用</button>
    </form>
    <div v-else-if="loadError" class="acc-form"><p class="acc-error" role="alert">{{ loadError }}</p><button type="button" class="acc-soft" @click="loadProfile">再试一次</button></div>
    <template v-else-if="profile">
      <header class="who">
        <button type="button" class="who-face" aria-label="换头像" @click="show('avatar')"><AvatarFace :avatar="profile.avatar" :name="name" /></button>
        <strong>{{ name }}</strong>
        <span>用户名 {{ profile.username }}（用于登录）</span>
        <button v-if="profile.avatar" type="button" class="acc-text change" @click="show('avatar')">换头像</button>
      </header>
      <div class="list">
        <button type="button" class="row" @click="editName"><span>昵称</span><i>{{ profile.displayName || '未设置' }}</i></button>
        <button v-if="email" type="button" class="row" @click="show('email')"><span>邮箱</span><i>{{ email.bound ? email.masked : '未绑定' }}</i></button>
        <button type="button" class="row" @click="editPassword"><span>修改密码</span></button>
        <button type="button" class="row" @click="show('devices')"><span>登录设备</span><i v-if="sessions.length">{{ sessions.length }} 台</i></button>
      </div>
      <div v-if="showAnalytics" class="list">
        <button type="button" class="row plain" role="switch" :aria-checked="!analyticsOptOut" @click="setOptOut(!analyticsOptOut)"><span>帮助改进鱼搭<small>记录你用了哪些功能，会关联到账号，不含衣服、照片和聊天内容</small></span><b class="switch" :class="{ on: !analyticsOptOut }"></b></button>
      </div>
      <button type="button" class="acc-text end" @click="openClosing">注销账号</button>

      <AccountSheet :open="sheet === 'avatar'" title="换头像" @close="sheet = ''">
        <div class="faces" role="radiogroup" aria-label="头像"><button v-for="a in AVATARS" :key="a.key" type="button" role="radio" :aria-checked="a.key === profile.avatar" :aria-label="a.name" @click="pickAvatar(a.key)"><AvatarFace :avatar="a.key" /></button></div>
        <p v-if="error" class="acc-error" role="alert">{{ error }}</p>
        <button type="button" class="acc-soft" @click="sheet = ''">好了</button>
      </AccountSheet>
      <AccountSheet :open="sheet === 'name'" title="改昵称" :busy="busy" @close="sheet = ''">
        <form class="acc-form" @submit.prevent="saveName">
          <input v-model="nickname" class="acc-input" maxlength="40" autocomplete="nickname" aria-label="昵称" /><p class="acc-tip">显示在鱼搭里。留空就显示用户名</p>
          <p v-if="error" class="acc-error" role="alert">{{ error }}</p><button class="acc-main" :disabled="busy">保存</button>
        </form>
      </AccountSheet>
      <EmailSheet v-if="email" :open="sheet === 'email'" :status="email" @close="sheet = ''" @changed="emailChanged" />
      <AccountSheet :open="sheet === 'password'" title="修改密码" :busy="busy" @close="sheet = ''">
        <form class="acc-form" @submit.prevent="savePassword">
          <label for="acc-old">当前密码</label><input id="acc-old" v-model="password.current" class="acc-input" type="password" autocomplete="current-password" />
          <label for="acc-new">新密码（至少 12 个字符）</label><input id="acc-new" v-model="password.next" class="acc-input" type="password" autocomplete="new-password" />
          <label for="acc-again">再输一次新密码</label><input id="acc-again" v-model="password.repeat" class="acc-input" type="password" autocomplete="new-password" />
          <label class="acc-check"><input v-model="password.others" type="checkbox" />同时退出其他设备</label>
          <p v-if="error" class="acc-error" role="alert">{{ error }}</p><button class="acc-main" :disabled="busy">保存</button>
        </form>
      </AccountSheet>
      <AccountSheet :open="sheet === 'devices'" title="登录设备" @close="sheet = ''">
        <p v-if="error || sessionsError" class="acc-error" role="alert">{{ error || sessionsError }}</p>
        <ul class="devices"><li v-for="s in sessions" :key="s.sessionRef">
          <div><strong>{{ s.device }}</strong><small>{{ s.current ? '这台设备' : `${accountTime(s.lastAccessAtMs)} 用过` }}{{ s.portable ? '，用链接登录' : '' }}</small></div>
          <button v-if="!s.current" type="button" :disabled="busy" :aria-label="`退出 ${s.device}`" @click="signOut(s)">退出</button>
        </li></ul>
        <button v-if="sessions.some(s => !s.current)" type="button" class="acc-soft" :disabled="busy" @click="signOut()">退出其他全部设备</button>
      </AccountSheet>
      <AccountSheet :open="sheet === 'closing'" title="注销账号" :busy="busy" @close="sheet = ''">
        <template v-if="preview">
          <p>{{ preview.closingDays }} 天后，也就是 {{ accountDay(preview.purgeAtMs) }}，下面这些会永久删除：</p>
          <ul class="losses"><li>{{ preview.garments }} 件衣服、{{ preview.outfits }} 套搭配和所有照片</li><li>上身图、作品、穿搭收藏和穿搭日历</li><li v-if="preview.points">没用完的 {{ preview.points }} 点</li></ul>
          <p class="acc-tip">在那之前用原来的密码登录，就能取消注销。删除后，用户名 {{ profile.username }} 不能再注册。</p>
        </template>
        <form class="acc-form" @submit.prevent="closeAccount">
          <label for="acc-closing">当前密码</label><input id="acc-closing" v-model="closingPassword" class="acc-input" type="password" autocomplete="current-password" />
          <p v-if="error" class="acc-error" role="alert">{{ error }}</p>
          <button class="acc-main red" :disabled="busy || !preview">注销</button><button type="button" class="acc-soft" :disabled="busy" @click="sheet = ''">再想想</button>
        </form>
      </AccountSheet>
    </template>
    <p class="toast" :class="{ on: toast }" role="status">{{ toast }}</p>
  </div>
</template>

<style scoped>
.acc { max-width: 520px; margin: 0 auto; }
.first { max-width: 420px; margin: 0 auto; }
.who { display: grid; justify-items: center; gap: 4px; margin-bottom: 20px; text-align: center; }
.who-face { border-radius: 50%; }
.who-face .face { width: 96px; height: 96px; font-size: 36px; }
.who strong { max-width: 100%; margin-top: 8px; overflow-wrap: anywhere; font-size: 20px; font-weight: 650; }
.who span { color: var(--muted); font-size: 14px; overflow-wrap: anywhere; }
.acc .change { text-decoration: underline; text-underline-offset: 4px; }
.list { margin-bottom: 14px; padding: 0 16px; border-radius: 18px; background: var(--surface); box-shadow: 0 0 0 1px var(--line); }
.acc .row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 54px; padding: 8px 0; text-align: left; font-size: 15px; }
.row + .row { border-top: 1px solid var(--line); }
.row span { flex: none; }
.row i { min-width: 0; margin-left: auto; overflow: hidden; color: var(--muted); font-size: 14px; font-style: normal; text-overflow: ellipsis; white-space: nowrap; }
.row:not(.plain)::after { content: ''; flex: none; width: 7px; height: 7px; margin-right: 2px; border: solid var(--muted-subtle); border-width: 1.5px 1.5px 0 0; transform: rotate(45deg); }
.row > span:only-of-type:last-child { margin-right: auto; }
.row.plain span { flex: 1; }
.row small { display: block; margin-top: 2px; color: var(--muted); font-size: 12px; line-height: 1.5; }
.switch { flex: none; position: relative; width: 46px; height: 28px; border-radius: 14px; background: var(--muted-subtle); transition: background .2s; }
.switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%; background: var(--surface); transition: transform .2s; }
.switch.on { background: var(--action-bg); } .switch.on::after { transform: translateX(18px); }
.acc .end { display: block; margin: 12px auto 0; padding: 0 16px; }
.faces { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin: 16px 0; }
.faces button { border-radius: 50%; } .faces .face { display: grid; width: 100%; aspect-ratio: 1; }
.faces [aria-checked='true'] { box-shadow: 0 0 0 3px var(--surface), 0 0 0 6px var(--ink); }
.devices { margin: 8px 0; padding: 0; list-style: none; }
.devices li { display: flex; align-items: center; gap: 12px; min-height: 60px; }
.devices li + li { border-top: 1px solid var(--line); }
.devices div { flex: 1; min-width: 0; } .devices strong { display: block; font-size: 15px; font-weight: 500; overflow-wrap: anywhere; } .devices small { color: var(--muted); font-size: 13px; }
.devices button { flex: none; min-width: 60px; min-height: 40px; border-radius: 20px; background: var(--surface-alt); font-size: 14px; }
.losses { margin: 12px 0; padding-left: 1.2em; list-style: disc; } .losses li + li { margin-top: 6px; }
.toast { position: fixed; z-index: 1100; left: 50%; bottom: calc(110px + env(safe-area-inset-bottom)); padding: 10px 18px; border-radius: 20px; color: var(--action-fg); background: var(--action-bg); font-size: 14px; opacity: 0; pointer-events: none; transform: translateX(-50%); transition: opacity .2s; }
.toast.on { opacity: 1; }
@media (prefers-reduced-motion: reduce) { .switch, .switch::after, .toast { transition: none; } }
</style>
