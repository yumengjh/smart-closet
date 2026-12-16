<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { CameraOutlined, SwapOutlined, ReloadOutlined, FieldTimeOutlined, CloseOutlined } from '@ant-design/icons-vue'
import { cameraError } from '../services/camera'
import { playSound } from '../services/sound'
import { captureCountdown, createCountdownRunner, nextCountdown, setCaptureCountdown } from '../wardrobe/captureCountdown'

const props = defineProps<{ continuous?: boolean; disabled?: boolean; count?: number; guidance?: string; countdown?: boolean }>()
const flash = ref(false)
const capturing = ref(false)
const emit = defineEmits<{ close: []; capture: [file: File, specify?: boolean] }>()
const video = ref<HTMLVideoElement>()
const facing = ref<'environment' | 'user'>('environment')
const loading = ref(false)
const ready = ref(false)
const error = ref('')
let stream: MediaStream | undefined
let epoch = 0
let closed = false
function release() { stream?.getTracks().forEach(track => track.stop()); stream = undefined; ready.value = false }
const remaining = ref(0)
const runner = createCountdownRunner()
function cancelCountdown() { runner.cancel(); remaining.value = 0 }
function close() { closed = true; epoch++; cancelCountdown(); release(); emit('close') }
function hidden() { if (document.visibilityState === 'hidden') cancelCountdown() }
async function start() {
  const attempt = ++epoch
  cancelCountdown(); release(); loading.value = true; error.value = ''
  try {
    const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing.value } }, audio: false })
    if (closed || attempt !== epoch) { next.getTracks().forEach(track => track.stop()); return }
    stream = next
    await nextTick()
    if (!video.value || closed || attempt !== epoch) { release(); return }
    video.value.srcObject = next
    await video.value.play()
  } catch (cause) { if (!closed && attempt === epoch) { release(); error.value = cameraError(cause) } }
  finally { if (!closed && attempt === epoch) loading.value = false }
}
function switchCamera() { facing.value = facing.value === 'environment' ? 'user' : 'environment'; void start() }
function shutter(specify = false) {
  if (!props.countdown || captureCountdown.value === 0) { takePhoto(specify); return }
  const source = video.value
  if (!source || !ready.value || closed || capturing.value || props.disabled) return
  runner.start(captureCountdown.value, left => { remaining.value = left; playSound('tick') }, () => { remaining.value = 0; playSound('pop'); takePhoto(specify) })
}
function takePhoto(specify = false) {
  const source = video.value
  if (!source || !ready.value || !source.videoWidth || closed || capturing.value || props.disabled) return
  capturing.value = true
  flash.value = false; requestAnimationFrame(() => { flash.value = true; window.setTimeout(() => { flash.value = false }, 380) })
  const canvas = document.createElement('canvas')
  canvas.width = source.videoWidth; canvas.height = source.videoHeight
  canvas.getContext('2d')!.drawImage(source, 0, 0)
  const attempt = epoch
  canvas.toBlob(blob => {
    capturing.value = false
    if (closed || attempt !== epoch) return
    if (!blob) { error.value = '照片暂时没有保存好，请再拍一次。'; return }
    emit('capture', new File([blob], `衣物照片-${Date.now()}.jpg`, { type: 'image/jpeg' }), specify)
    if (!props.continuous) close()
  }, 'image/jpeg', .92)
}
onMounted(() => { document.addEventListener('visibilitychange', hidden); void start() })
onBeforeUnmount(() => { document.removeEventListener('visibilitychange', hidden); closed = true; epoch++; cancelCountdown(); release() })
</script>

<template>
  <a-modal :open="true" :title="continuous ? '连续拍摄衣物' : '拍一张衣物照片'" :footer="null" :width="640" @cancel="close">
    <p class="camera-guidance">{{ guidance || '让想录入的衣物尽量完整地出现在画面里，不用露脸也可以。' }}</p>
    <div class="camera-preview"><video ref="video" autoplay muted playsinline aria-label="摄像头预览" @loadeddata="ready = true" /><a-spin v-if="loading" class="camera-loading" /><span v-if="flash" class="camera-flash" aria-hidden="true"></span><span v-if="remaining" :key="remaining" class="camera-countdown" role="status" aria-live="assertive">{{ remaining }}</span><span v-if="continuous && count" :key="count" class="camera-count" role="status">已收 {{ count }} 件</span></div>
    <a-alert v-if="error" type="warning" :message="error" show-icon />
    <div class="camera-actions">
      <div class="camera-secondary">
        <a-button class="camera-soft" @click="close">返回选择照片</a-button>
        <a-button v-if="error" class="camera-soft" :loading="loading" @click="start"><ReloadOutlined /> 重试</a-button>
        <a-button v-else class="camera-soft" :disabled="loading" @click="switchCamera"><SwapOutlined /> 切换摄像头</a-button>
        <a-button v-if="countdown" class="camera-soft" :disabled="loading || Boolean(remaining)" :aria-label="captureCountdown ? `拍照倒计时 ${captureCountdown} 秒，点按切换` : '拍照倒计时已关闭，点按切换'" @click="setCaptureCountdown(nextCountdown(captureCountdown))"><FieldTimeOutlined /> {{ captureCountdown ? `${captureCountdown} 秒` : '倒计时' }}</a-button>
        <a-button v-if="continuous" class="camera-soft" :disabled="!ready || loading || capturing || disabled || Boolean(remaining)" @click="shutter(true)">拍摄并指定目标</a-button>
      </div>
      <a-button v-if="remaining" type="primary" class="camera-shutter" @click="cancelCountdown"><CloseOutlined /> 取消</a-button>
      <a-button v-else type="primary" class="camera-shutter" :disabled="!ready || loading || capturing || disabled" @click="shutter()"><CameraOutlined /> {{ continuous ? '拍下即上传' : '使用这张照片' }}</a-button>
    </div>
  </a-modal>
</template>

<style scoped>
.camera-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 16px; }
.camera-secondary { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; min-width: 0; }
.camera-actions .ant-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 44px; padding: 0 18px; border-radius: 999px; font-size: 14px; }
.camera-actions .camera-soft.ant-btn { border: 0; background: var(--surface-alt); color: var(--ink); }
.camera-actions .camera-soft.ant-btn:not(:disabled):hover { color: var(--accent-strong); background: var(--accent-soft); }
.camera-actions .camera-shutter.ant-btn { flex: none; min-width: 200px; height: 52px; font-size: 16px; font-weight: 600; box-shadow: 0 14px 26px -18px var(--accent); }
.camera-actions .camera-shutter.ant-btn:disabled { box-shadow: none; }
@media (max-width: 767px) {
  .camera-actions { flex-direction: column-reverse; align-items: stretch; gap: 12px; }
  .camera-actions .camera-shutter.ant-btn { width: 100%; min-width: 0; height: 60px; font-size: 17px; }
  .camera-secondary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .camera-secondary > :nth-child(odd):last-child { grid-column: 1 / -1; }
  .camera-secondary .ant-btn { height: 44px; padding: 0 8px; font-size: 13px; }
  .camera-countdown { font-size: 72px; }
}
.camera-flash { position: absolute; inset: 0; background: #fff; pointer-events: none; animation: camera-flash .38s ease-out forwards; }
.camera-count { position: absolute; z-index: 1; top: 12px; left: 12px; padding: 4px 10px; border-radius: 999px; background: #000000a0; color: #fff; font-size: 12px; font-variant-numeric: tabular-nums; animation: count-bump .35s cubic-bezier(.34, 1.56, .64, 1); }
.camera-countdown { position: absolute; inset: 44px 12px 12px; display: flex; align-items: center; justify-content: center; font-size: 96px; font-weight: 600; color: #fff; text-shadow: 0 2px 16px #000000a0; pointer-events: none; font-variant-numeric: tabular-nums; animation: countdown-pop .6s ease-out; }
@keyframes countdown-pop { from { transform: scale(1.5); opacity: .4; } }
@keyframes camera-flash { from { opacity: .75; } to { opacity: 0; } }
@keyframes count-bump { from { transform: scale(1.25); } }
@media (prefers-reduced-motion: reduce) { .camera-flash { animation-duration: .01ms; opacity: 0; } .camera-count { animation: none; } .camera-countdown { animation: none; } }
</style>
