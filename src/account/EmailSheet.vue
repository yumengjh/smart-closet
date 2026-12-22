<script setup lang="ts">
// 绑定、更换、解绑邮箱（server#296 设计 4.6 节）。邮箱与验证码不进埋点。
import { ref, watch } from 'vue'
import AccountSheet from './AccountSheet.vue'
import { codeProblem, emailApi, emailProblem, type EmailStatus, type EmailView } from '../services/emailAccount'
import { useEmailCode } from '../composables/useEmailCode'

const props = defineProps<{ open: boolean; status: EmailStatus }>()
const emit = defineEmits<{ close: []; changed: [view: EmailView, text: string] }>()
const mode = ref<'bind' | 'unbind'>('bind')
const email = ref(''); const password = ref(''); const code = ref(''); const busy = ref(false); const error = ref('')
let sentEmail = ''
const sender = useEmailCode(() => emailApi.requestBindCode(email.value, password.value))
watch(email, value => { if (sender.sent.value && value.trim().toLowerCase() !== sentEmail) sender.reset() })
watch(() => props.open, () => { mode.value = 'bind'; email.value = ''; password.value = ''; code.value = ''; error.value = '' })

async function sendCode() {
  error.value = emailProblem(email.value) || (password.value ? '' : '请输入当前密码。')
  if (!error.value && await sender.request()) sentEmail = email.value.trim().toLowerCase()
}
async function submit() {
  if (busy.value) return
  const unbind = mode.value === 'unbind'
  error.value = unbind ? (password.value ? '' : '请输入当前密码。') : emailProblem(email.value) || codeProblem(code.value)
  if (error.value) return
  busy.value = true
  try {
    const view = unbind ? await emailApi.unbind(password.value) : await emailApi.bind(email.value, code.value)
    emit('changed', view, unbind ? '邮箱已解绑' : props.status.bound ? '邮箱已更换' : '邮箱已绑定')
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '没成功，请稍后再试。' }
  finally { busy.value = false }
}
</script>

<template>
  <AccountSheet :open="open" :title="mode === 'unbind' ? '解绑邮箱' : status.bound ? '更换邮箱' : '绑定邮箱'" :busy="busy" @close="emit('close')">
    <p class="acc-tip">{{ mode === 'unbind' ? '解绑后不能再用邮箱找回密码，忘了密码只能找管理员。' : '用来登录和找回密码。' }}</p>
    <form class="acc-form" @submit.prevent="submit">
      <template v-if="mode === 'bind'"><label for="acc-email">{{ status.bound ? '新邮箱' : '邮箱' }}</label><input id="acc-email" v-model="email" class="acc-input" type="email" inputmode="email" maxlength="254" autocomplete="email" /></template>
      <label for="acc-email-pass">当前密码</label><input id="acc-email-pass" v-model="password" class="acc-input" type="password" autocomplete="current-password" />
      <template v-if="mode === 'bind'">
        <label for="acc-email-code">验证码</label>
        <div class="code"><input id="acc-email-code" v-model="code" class="acc-input" inputmode="numeric" maxlength="6" autocomplete="one-time-code" /><button type="button" :disabled="sender.disabled.value" @click="sendCode">{{ sender.label.value }}</button></div>
        <p v-if="sender.sent.value && !sender.error.value" class="acc-tip">已发送，去邮箱看看，10 分钟内有效。</p>
      </template>
      <p v-if="error || sender.error.value" class="acc-error" role="alert">{{ error || sender.error.value }}</p>
      <button class="acc-main" :class="{ red: mode === 'unbind' }" :disabled="busy">{{ mode === 'unbind' ? '解绑' : status.bound ? '更换' : '绑定' }}</button>
      <button v-if="mode === 'unbind'" type="button" class="acc-soft" :disabled="busy" @click="mode = 'bind'; error = ''">返回</button>
      <button v-else-if="status.bound" type="button" class="acc-text" :disabled="busy" @click="mode = 'unbind'; error = ''">解绑现在的邮箱</button>
    </form>
  </AccountSheet>
</template>

<style scoped>
.code { display: flex; gap: 8px; }
.code button { flex: none; min-width: 108px; padding: 0 14px; border-radius: 14px; background: var(--surface-alt); font-size: 14px; }
</style>
