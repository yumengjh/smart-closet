<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeftOutlined, PictureOutlined, CameraOutlined, RotateRightOutlined, ArrowRightOutlined, InfoCircleOutlined } from '@ant-design/icons-vue'
import CameraCapture from '../components/CameraCapture.vue'
import QuickIntake from '../components/QuickIntake.vue'
import PageTitle from '../shell/PageTitle.vue'
import { goBack } from '../shell/goBack'
import BatchIntake from '../components/BatchIntake.vue'
import GarmentEdgeHelp from '../components/GarmentEdgeHelp.vue'
import { useProcessingStore } from '../stores/processing'
import { takeTryOnIntake } from '../tryon/intake'
import { track } from '../services/analytics'
import { addView } from '../wardrobe/addView'
import { hasCamera, prefersNativeCamera } from '../services/camera'
import { closetApi, request, usingMocks, type ClosetTask, type ProcessingChoice } from '../services/api'

const router = useRouter()
const route = useRoute()
const quickEnabled = ref<boolean>()
const view = computed(() => addView({ mode: route.query.mode, from: route.query.from, quickEnabled: quickEnabled.value }))
const hint = computed(() => view.value === 'multiple' ? '多张单件照、多件同框或自拍，分开整理后逐件核对。' : view.value === 'single' ? '一次处理一张，自己选处理方式。' : '一张照片一件衣服，拍完就能拍下一件。网上看中、还没买的可以切到种草。')
function back() { if (view.value === 'quick' || (view.value === 'single' && quickEnabled.value === false)) goBack(router, '/wardrobe'); else void router.push({ path: '/add', query: route.query.wanted ? { wanted: route.query.wanted } : {} }) }
const file = ref<File>()
const preview = ref('')
const mode = ref<Exclude<ClosetTask['mode'], '图片整理'>>('识别并整理')
const busy = ref(false)
const error = ref('')
const configError = ref('')
const quotaLeft = ref<number | null>(null)
const quotaLimit = ref<number | null>(null)
const quotaError = ref('')
const cameraAvailable = ref(false)
const cameraOpen = ref(false)
const mobileCamera = ref(false)
const fileInput = ref<HTMLInputElement>()
const rearInput = ref<HTMLInputElement>()
const selfieInput = ref<HTMLInputElement>()
const reuseTransparency = ref(false)
let alive = true
let cameraEpoch = 0
const restage = ref(true)
const precut = ref(false)
const postcut = ref(true)
const rotationDegrees = ref(0)
const generationChoices = ref<ProcessingChoice[]>([])
const recognitionChoices = ref<ProcessingChoice[]>([])
const generationChoice = ref('')
const recognitionChoice = ref('')
const isAI = computed(() => mode.value !== '本地透明图')
const configured = computed(() => !isAI.value || (recognitionChoices.value.length > 0 && (mode.value === '仅识别' || generationChoices.value.length > 0)))
const modes = [
  { value: '识别并整理', title: '识别并整理', body: '填写信息，整理照片并制作透明图。', suitable: '适合自拍、穿着照或需要整理外观的单件。', cost: '识别 1 次 + 整理 1 次 · 需要等待模型' },
  { value: '仅识别', title: '仅识别信息', body: '自动填写信息，保留原照片。', suitable: '照片已拍得满意，无需改变外观。', cost: '1 次 AI 任务额度 · 不生成新图片' },
  { value: '本地透明图', title: '本地去背景', body: '保留照片里的外观，衣物信息自己填写。', suitable: '适合平铺或悬挂；穿着照可能保留人物。', cost: '0 次 · 不发送云端' },
]
const selectedMode = computed(() => modes.find(option => option.value === mode.value)!)

async function detectCamera() {
  const attempt = ++cameraEpoch
  const available = await hasCamera(navigator.mediaDevices)
  if (alive && attempt === cameraEpoch) cameraAvailable.value = available
}
function pickAlbum() { track('add_source', { source: 'album' }); fileInput.value?.click() }
function openCamera() { track('add_source', { source: 'camera' }); cameraOpen.value = true }
function chooseCamera({ key }: { key: string | number }) { track('add_source', { source: 'camera' }); (key === 'selfie' ? selfieInput.value : rearInput.value)?.click() }
onMounted(async () => {
  const fromTryOn = takeTryOnIntake(); if (fromTryOn) setFile(fromTryOn)
  void request<{quickIntake:boolean}>('/api/processing/capabilities').then(flags => { if (alive) quickEnabled.value = flags.quickIntake }).catch(() => { if (alive) quickEnabled.value = false })
  mobileCamera.value = prefersNativeCamera()
  void detectCamera()
  navigator.mediaDevices?.addEventListener('devicechange', detectCamera)
  const [quota, choices] = await Promise.allSettled([closetApi.quota(), closetApi.processingChoices()])
  if (!alive) return
  if (quota.status === 'fulfilled') { quotaLeft.value = Math.max(0, quota.value.limit - quota.value.used); quotaLimit.value = quota.value.limit }
  else quotaError.value = '暂时无法读取今日额度，请稍后重试。本地去背景仍可使用。'
  if (choices.status === 'fulfilled') {
    generationChoices.value = choices.value.generation; recognitionChoices.value = choices.value.recognition
    generationChoice.value = choices.value.generation[0]?.value || ''; recognitionChoice.value = choices.value.recognition[0]?.value || ''
  } else configError.value = choices.reason instanceof Error ? choices.reason.message : '暂时无法读取模型配置。本地去背景仍可使用。'
})
function setFile(candidate?: File) {
  if (!candidate || busy.value) return
  error.value = ''
  const extension = candidate.name.split('.').pop()?.toLowerCase()
  if (!['image/jpeg', 'image/png'].includes(candidate.type) && !(candidate.type === '' && ['jpg', 'jpeg', 'png'].includes(extension || ''))) { error.value = '请选择 JPEG 或 PNG 图片，HEIC 请先转换为 JPEG。'; return }
  if (candidate.size > 50 * 1024 * 1024) { error.value = '图片不能超过 50 MB。'; return }
  if (preview.value) URL.revokeObjectURL(preview.value)
  file.value = candidate; rotationDegrees.value = 0; preview.value = URL.createObjectURL(candidate)
}
// Hidden inputs are triggered synchronously by Ant Design buttons or menu actions.
function handleFileChange(event: Event) { const input = event.currentTarget as HTMLInputElement; setFile(input.files?.[0]); input.value = '' }
function drop(event: DragEvent) { event.preventDefault(); if (!busy.value) setFile(event.dataTransfer?.files[0]) }
onBeforeUnmount(() => { alive = false; cameraEpoch++; navigator.mediaDevices?.removeEventListener('devicechange', detectCamera); if (preview.value) URL.revokeObjectURL(preview.value) })
async function submit() {
  if (!file.value || busy.value || usingMocks || !configured.value || isAI.value && (Boolean(configError.value || quotaError.value) || quotaLeft.value === null || quotaLeft.value === 0)) return
  busy.value = true; error.value = ''
  try {
    const generation = JSON.parse(generationChoice.value || '{}') as { provider?: string; model?: string }
    const recognition = JSON.parse(recognitionChoice.value || '{}') as { provider?: string; model?: string }
    const task = await closetApi.create(file.value, mode.value, { restage: restage.value, precut: precut.value, postcut: postcut.value, rotationDegrees: rotationDegrees.value, transparencyPolicy: reuseTransparency.value ? 'AUTO' : 'FORCE',
      generationProvider: generation.provider, generationModel: generation.model, recognitionProvider: recognition.provider, recognitionModel: recognition.model })
    useProcessingStore().trackTask(task, true)
    track('intake_submit', { count: '1', recognize: mode.value === '本地透明图' ? 'local' : 'online', wanted: false })
    await router.replace({ path: `/garment/${task.garmentId}`, query: { task: task.id } })
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '提交失败，照片仍保留在此处。' }
  finally { busy.value = false }
}
</script>

<template>
  <div class="add-page redesigned-intake">
    <input ref="fileInput" class="hidden-file-input" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" tabindex="-1" :disabled="busy" @change="handleFileChange" />
    <input ref="rearInput" class="hidden-file-input" type="file" accept="image/jpeg,image/png" capture="environment" tabindex="-1" :disabled="busy" @change="handleFileChange" />
    <input ref="selfieInput" class="hidden-file-input" type="file" accept="image/jpeg,image/png" capture="user" tabindex="-1" :disabled="busy" @change="handleFileChange" />
    <CameraCapture v-if="cameraOpen" @close="cameraOpen = false" @capture="setFile" />
    <!-- 清新改版 §4.3：标题进顶栏，说明收进“？”；录入方式用胶囊分段，和快速入柜面板同宽。 -->
    <PageTitle title="添加衣物" :hint="hint" />
    <div class="entry-bar"><a-button type="text" class="back-link" aria-label="返回" :disabled="view === 'single' && busy" @click="back"><ArrowLeftOutlined /></a-button></div>
    <a-skeleton v-if="view === 'loading'" active :paragraph="{ rows: 6 }" class="add-skeleton" />
    <QuickIntake v-else-if="view === 'quick'" />
    <KeepAlive><BatchIntake v-if="view === 'multiple'" embedded /></KeepAlive>
    <template v-if="view === 'single'">
    <section class="single-intake">
      <!-- 与快速添加同款大卡片：居中标题、胶囊按钮、底部小字。 -->
      <div class="capture-panel" @dragover.prevent @drop="drop">
        <template v-if="!file">
          <h2 class="capture-title">选一张想收进衣柜的照片</h2>
          <p class="capture-lead">平铺、悬挂或自拍都可以，让想录入的衣物完整入镜</p>
          <div class="capture-actions">
            <a-button type="primary" size="large" class="capture-main" @click="pickAlbum()"><PictureOutlined /> 选择照片</a-button>
            <a-dropdown v-if="mobileCamera" :trigger="['click']"><a-button size="large" class="capture-soft"><CameraOutlined /> 拍一张照片</a-button><template #overlay><a-menu @click="chooseCamera"><a-menu-item key="rear">拍衣物（后置摄像头）</a-menu-item><a-menu-item key="selfie">自拍（前置摄像头）</a-menu-item></a-menu></template></a-dropdown>
            <a-button v-else-if="cameraAvailable" size="large" class="capture-soft" @click="openCamera()"><CameraOutlined /> 拍一张照片</a-button>
          </div>
        </template>
        <template v-else>
          <h2 class="capture-title">照片已选好</h2>
          <div class="single-preview"><img :src="preview" alt="上传原图预览" :style="{ transform: `rotate(${rotationDegrees}deg)` }" /></div>
          <div class="preview-file"><PictureOutlined /><span>{{ file.name }}</span><small>{{ (file.size / 1024 / 1024).toFixed(1) }} MB</small></div>
          <div class="capture-actions">
            <a-button size="large" class="capture-soft" :disabled="busy" @click="fileInput?.click()"><PictureOutlined /> 更换照片</a-button>
            <a-button size="large" class="capture-soft" :disabled="busy" @click="rotationDegrees = (rotationDegrees + 90) % 360"><RotateRightOutlined /> 旋转</a-button>
          </div>
        </template>
        <p class="capture-hint">{{ file ? 'T恤、衬衫、外套、裤裙、鞋帽包及配饰均可录入' : '也可将照片拖到这里 · JPEG / PNG · 最大 50 MB' }}</p>
      </div>
      <!-- 处理方式：单栏，沿用快速添加录入设置的标题、说明与单选卡片。 -->
      <section class="single-options" aria-label="处理方式">
        <div class="options-heading"><h3>处理方式</h3><a-popover :trigger="['hover','click']" title="怎么选择处理方式"><template #content><div class="mode-help"><p v-for="option in modes" :key="option.value"><strong>{{option.title}}</strong><br />{{option.suitable}}<br />{{option.cost}}</p></div></template><a-button type="text" shape="circle" aria-label="了解单件处理方式"><InfoCircleOutlined /></a-button></a-popover></div>
        <a-radio-group v-model:value="mode" :disabled="busy" class="single-mode-list" aria-label="单件处理方式">
          <a-radio v-for="option in modes" :key="option.value" :value="option.value" class="single-mode-card" :class="{ selected: mode === option.value }">
            <span class="mode-copy"><strong>{{ option.title }}</strong><small>{{ option.body }}</small></span>
          </a-radio>
        </a-radio-group>
        <a-collapse class="add-advanced" ghost><a-collapse-panel key="options" header="按自己的习惯调整" :disabled="busy">
          <p class="advanced-intro">默认已经替你选好，想调整时再打开就好。</p>
          <div class="advanced-choices">
            <label v-if="isAI && recognitionChoices.length" class="choice-line"><span>识图模型<small>负责填写衣物信息</small></span><a-select v-model:value="recognitionChoice" :options="recognitionChoices" :disabled="busy" class="choice-select" aria-label="识图模型" /></label>
            <template v-if="mode === '识别并整理'">
              <label v-if="generationChoices.length" class="choice-line"><span>图片模型<small>负责整理衣物照片</small></span><a-select v-model:value="generationChoice" :options="generationChoices" :disabled="busy" class="choice-select" aria-label="图片模型" /></label>
              <label class="choice-line"><span>摆正并适度整理<small>减轻随机褶皱，保留衣物原款</small></span><a-switch v-model:checked="restage" :disabled="busy" aria-label="摆正并适度整理" /></label>
              <label class="choice-line"><span>先去掉原背景<small>适合复杂背景的单件照片；穿着照会自动跳过</small></span><a-switch v-model:checked="precut" :disabled="busy" aria-label="先去掉原背景" /></label>
              <label class="choice-line"><span>制作透明图<small>方便之后放进穿搭画板</small></span><a-switch v-model:checked="postcut" :disabled="busy" aria-label="制作透明图" /></label>
            </template>
            <label v-if="mode === '本地透明图'" class="choice-line"><span>背景已经透明，直接做透明图<small>仅适用于已经去干净背景的衣物图；截图的透明圆角不算</small></span><a-switch v-model:checked="reuseTransparency" :disabled="busy" aria-label="背景已经透明，直接做透明图" /></label>
          </div>
        </a-collapse-panel></a-collapse>
        <a-alert v-if="usingMocks" type="warning" message="演示模式禁止提交 AI 任务。请连接真实后端使用。" show-icon class="form-alert" />
        <a-alert v-if="isAI && (configError || quotaError || !configured)" type="warning" :message="configError || quotaError || '当前模式需要的模型未配置。你可以先使用本地去背景，或联系管理员。'" show-icon class="form-alert" />
        <a-alert v-if="error" type="error" :message="error" show-icon class="form-alert" />
        <p class="cost-line">当前：{{ selectedMode.title }} · {{ isAI ? '1 次 AI 任务额度' : '0 次' }}<small v-if="isAI">今日剩余 {{ quotaLeft === null ? '—' : quotaLeft }} / {{ quotaLimit ?? '—' }} 次</small></p>
        <a-button type="primary" block size="large" :loading="busy" :disabled="!file || usingMocks || !configured || isAI && (Boolean(configError || quotaError) || quotaLeft === null || quotaLeft === 0)" class="submit-garment" @click="submit">{{ busy ? '正在上传并提交…' : isAI && quotaLeft === 0 ? '今日 次数已用完' : !file ? '选择照片后开始处理' : mode === '仅识别' ? '开始识别衣物信息' : mode === '本地透明图' ? '开始本地去背景' : '识别并整理' }}<ArrowRightOutlined v-if="!busy" /></a-button>
        <p class="privacy-note">{{ isAI ? '照片将发送到已配置的模型服务。处理时长由模型决定，结果返回后请检查衣物细节。' : '照片由你的衣柜服务本地处理，不发送到云端模型。衣物信息可以稍后慢慢填写。' }}</p>
      </section>
    </section>
    </template>
    <GarmentEdgeHelp v-if="view !== 'quick' && view !== 'loading'" />
  </div>
</template>

<style scoped>
/* 与快速添加（QuickIntake.vue 的 .capture-panel）同款：一栏 760px、浅底大圆角、柔光、胶囊按钮。 */
.redesigned-intake{max-width:760px}
.entry-bar{display:flex;align-items:center;gap:8px;margin:4px 0 20px}
.entry-bar .back-link.ant-btn{flex:none;width:44px;height:44px;margin:0;border-radius:50%;color:var(--muted-strong);background:var(--surface-alt)}
.add-skeleton{margin:0}
.hidden-file-input{display:none}
.single-intake{display:block}
.capture-panel{position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;padding:56px 32px 44px;border-radius:36px;background:var(--surface-alt);text-align:center;isolation:isolate}
.capture-panel::before,.capture-panel::after{content:'';position:absolute;z-index:-1;border-radius:50%;pointer-events:none}
.capture-panel::before{top:-140px;right:-100px;width:360px;height:360px;background:radial-gradient(circle,var(--accent-soft) 0,transparent 70%)}
.capture-panel::after{bottom:-160px;left:-120px;width:320px;height:320px;background:radial-gradient(circle,color-mix(in srgb,var(--accent-soft) 70%,transparent) 0,transparent 70%)}
.capture-title{margin:0;font-size:28px;line-height:1.3;font-weight:600;letter-spacing:-.5px;color:var(--ink)}
.capture-lead{margin:12px 0 0;font-size:14px;line-height:1.7;color:var(--muted)}
.capture-actions{display:flex;justify-content:center;gap:12px;width:100%;max-width:440px;margin-top:40px}
.capture-actions .ant-btn{flex:1;height:60px;border-radius:999px;font-size:17px;font-weight:600;display:flex;justify-content:center;align-items:center;gap:8px}
.capture-actions .capture-main{flex:1.3}
.capture-actions .anticon{font-size:21px}
.capture-main.ant-btn{box-shadow:0 16px 30px -18px var(--accent)}
.capture-main.ant-btn:disabled{box-shadow:none}
.capture-soft.ant-btn{border:0;background:var(--surface);color:var(--ink)}
.capture-soft.ant-btn:not(:disabled):hover{color:var(--accent-strong);background:var(--accent-soft)}
.capture-hint{margin:14px 0 0;font-size:12px;color:var(--muted-subtle)}
.single-preview{width:100%;max-width:440px;margin-top:28px;border-radius:28px;background:var(--surface);overflow:hidden}
.single-preview img{display:block;width:100%;height:300px;object-fit:contain;padding:16px;transition:transform .3s ease}
.preview-file{display:flex;align-items:center;justify-content:center;gap:8px;max-width:100%;margin-top:14px;font-size:13px;color:var(--muted-strong)}
.preview-file span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.preview-file small{flex:none;color:var(--muted)}
.preview-file+.capture-actions{margin-top:24px}
.single-options{margin-top:32px;padding:0 4px}
.options-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.options-heading h3{margin:0;font-size:15px}
.options-heading :deep(.ant-btn){color:var(--muted)}
.mode-help{max-width:320px;line-height:1.8;font-size:13px}.mode-help p+p{margin-top:16px}
.single-mode-list{display:grid;gap:12px;width:100%}
.single-mode-card.ant-radio-wrapper{display:flex;align-items:center;gap:10px;width:100%;min-height:54px;margin:0;padding:12px 16px;border:1px solid var(--line);border-radius:var(--radius-md);background:var(--surface)}
.single-mode-card.selected{background:var(--selection-bg);border-color:var(--ink)}
.single-mode-card :deep(.ant-radio+span){padding:0;min-width:0;flex:1}
.single-mode-card :deep(.ant-radio-checked .ant-radio-inner){border-color:var(--accent);background:var(--accent)}
.single-mode-card .mode-copy{display:block}
.single-mode-card strong{display:block;font-size:14px;font-weight:500;color:var(--ink)}
.single-mode-card small{display:block;margin-top:6px;font-size:12px;line-height:1.6;color:var(--muted)}
.single-options :deep(.add-advanced.ant-collapse){margin-top:24px;border-top:1px solid var(--line);border-radius:0}
.single-options :deep(.add-advanced>.ant-collapse-item>.ant-collapse-header){padding:20px 0 12px;font-size:15px;font-weight:600}
.advanced-intro{margin:0 0 4px;font-size:12px;color:var(--muted)}
.advanced-choices{display:grid}
.choice-line{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 0}
.choice-line+.choice-line{border-top:1px solid var(--line)}
.choice-line>span{min-width:0;font-size:14px}
.choice-line small{display:block;margin-top:4px;font-size:12px;line-height:1.6;color:var(--muted)}
.form-alert{margin:16px 0 0}
.cost-line{margin:24px 0 12px;text-align:center;font-size:14px;font-weight:600;color:var(--ink)}
.cost-line small{display:block;margin-top:4px;font-size:12px;font-weight:400;color:var(--muted)}
.submit-garment.ant-btn{display:flex;align-items:center;justify-content:center;gap:8px;height:60px;border-radius:999px;font-size:17px;font-weight:600;box-shadow:0 16px 30px -18px var(--accent)}
.submit-garment.ant-btn:disabled{box-shadow:none;color:var(--muted-subtle);background:var(--surface-alt);border-color:transparent}
.privacy-note{margin:14px 0 0;text-align:center;font-size:12px;line-height:1.7;color:var(--muted-subtle)}
@media(max-width:767px){
  .entry-bar{margin-bottom:16px}
  .capture-panel{padding:44px 20px 32px;border-radius:30px}
  .capture-panel::before{width:240px;height:240px;top:-100px;right:-80px}
  .capture-panel::after{width:220px;height:220px;bottom:-120px;left:-90px}
  .capture-title{font-size:23px}
  .capture-actions{margin-top:32px;gap:10px}
  .capture-actions .ant-btn{height:56px;font-size:16px}
  .single-preview img{height:260px}
  .single-options{margin-top:24px;padding:0}
}
@media(prefers-reduced-motion:reduce){.single-preview img{transition:none}}
</style>
