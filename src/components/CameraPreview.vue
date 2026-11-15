<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Camera, CameraOff, Eye, EyeOff, ShieldCheck, Pause, Play, Square, X } from 'lucide-vue-next'
import { useMonitorStore } from '@/stores/monitor'
import PostureIllustration from './PostureIllustration.vue'
const store = useMonitorStore()
const video = ref<HTMLVideoElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const hasPreview = computed(() => !!store.stream && store.settings.showPreview)
const statusText = computed(() => {
  if (store.demo) return '演示画面 · 模拟数据'
  if (store.phase === 'paused') return '监测已暂停'
  if (store.busy) return '正在准备…'
  if (store.phase === 'calibrating') return '正在校准'
  if (store.phase === 'ready') return '等待校准'
  if (store.phase === 'monitoring') return store.stateLabel
  return '摄像头未开启'
})
const connections = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [7, 11], [8, 12]]
let resize: ResizeObserver | null = null

async function changeView(event: Event) {
  const view = (event.target as HTMLSelectElement).value
  if (view !== 'front' && view !== 'side') return
  if (store.demo && store.phase !== 'idle') await store.endSession()
  await store.updateSettings({ view })
}
async function attach() {
  if (!video.value) return
  video.value.srcObject = store.stream
  if (store.stream) { try { await video.value.play() } catch { /* 视频等待挂载后播放 */ } }
}
function updateVideoSize() {
  const source = video.value
  if (!source?.videoWidth || !source.videoHeight) return
  store.updateVideoSize(source.videoWidth, source.videoHeight)
  draw()
}
function draw() {
  const target = canvas.value
  if (!target) return
  const rect = target.getBoundingClientRect()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  target.width = Math.round(rect.width * dpr)
  target.height = Math.round(rect.height * dpr)
  const ctx = target.getContext('2d')
  if (!ctx) return
  ctx.scale(dpr, dpr)
  ctx.clearRect(0, 0, rect.width, rect.height)
  if (!hasPreview.value || !store.settings.showSkeleton) return
  const points = store.landmarks
  const scale = Math.min(rect.width / store.frameWidth, rect.height / store.frameHeight)
  const w = store.frameWidth * scale
  const h = store.frameHeight * scale
  const ox = (rect.width - w) / 2
  const oy = (rect.height - h) / 2
  ctx.strokeStyle = store.state === 'bad' ? '#ffc46b' : '#ffffff'
  ctx.fillStyle = '#ffffff'
  ctx.lineWidth = 2
  for (const [from, to] of connections) {
    const a = points[from!]
    const b = points[to!]
    if (!a || !b || (a.visibility ?? 1) < 0.55 || (b.visibility ?? 1) < 0.55) continue
    ctx.beginPath()
    ctx.moveTo(ox + a.x * w, oy + a.y * h)
    ctx.lineTo(ox + b.x * w, oy + b.y * h)
    ctx.stroke()
  }
  for (const i of [0, 7, 8, 11, 12, 13, 14, 15, 16]) {
    const p = points[i]
    if (!p || (p.visibility ?? 1) < 0.55) continue
    ctx.beginPath(); ctx.arc(ox + p.x * w, oy + p.y * h, 3, 0, Math.PI * 2); ctx.fill()
  }
}
watch(() => store.stream, attach)
watch(() => [store.landmarks, store.settings.showSkeleton, store.settings.showPreview], draw)
onMounted(() => {
  if (video.value) store.bindCameraPreview(video.value)
  void attach()
  if (canvas.value) { resize = new ResizeObserver(draw); resize.observe(canvas.value) }
  window.addEventListener('resize', updateVideoSize)
  window.addEventListener('orientationchange', updateVideoSize)
})
onBeforeUnmount(() => {
  resize?.disconnect()
  window.removeEventListener('resize', updateVideoSize)
  window.removeEventListener('orientationchange', updateVideoSize)
  if (video.value) video.value.srcObject = null
  store.bindCameraPreview(null)
})
</script>

<template>
  <div class="camera-panel" :class="[{ 'has-video': hasPreview }, store.running && store.stateColor ? 'tone-' + store.stateColor : '']">
    <div class="camera-stage">
      <video ref="video" autoplay muted playsinline @loadedmetadata="updateVideoSize" :class="{ 'camera-preview-hidden': !hasPreview }" />
      <canvas ref="canvas" :class="{ invisible: !hasPreview }" />
      <div v-if="!hasPreview" class="camera-placeholder">
        <PostureIllustration v-if="!store.stream && store.phase !== 'paused'" :view="store.demo && store.phase !== 'idle' ? 'front' : store.settings.view" :bad="store.demo && store.phase !== 'idle' && store.demoPose === 'bad'" />
        <template v-else><CameraOff :size="38" :stroke-width="1.5" /><p>{{ store.phase === 'paused' ? '监测已暂停，摄像头已关闭' : '画面已隐藏，监测仍在进行' }}</p></template>
        <span v-if="store.demo && store.demoPose === 'absent'" class="demo-absent">演示：已离开座位</span>
      </div>

      <div class="hud-top">
        <span class="hud-pill hud-status"><span class="status-dot" :class="store.running ? 'on' : ''" />{{ statusText }}</span>
        <div class="hud-tools">
          <button v-if="store.stream" class="hud-pill" @click="store.updateSettings({ showPreview: !store.settings.showPreview })">
            <Eye v-if="store.settings.showPreview" :size="16" /><EyeOff v-else :size="16" />{{ store.settings.showPreview ? '隐藏画面' : '显示画面' }}
          </button>
          <label class="hud-pill hud-select camera-mode-select"><Camera :size="16" /><span class="sr-only">监测模式</span><select aria-label="监测模式" title="切换模式会结束当前监测，请按新机位重新开始" :value="store.demo && store.phase !== 'idle' ? 'front' : store.settings.view" :disabled="store.busy || store.phase === 'calibrating'" @change="changeView"><option value="front">正面模式</option><option value="side">侧面模式</option></select></label>
        </div>
      </div>

      <div v-if="store.phase === 'loading'" class="camera-loading"><span class="loader" /><span>正在准备摄像头与本地识别…</span></div>
      <div v-if="store.phase === 'calibrating'" class="calibration-overlay">
        <span class="calibration-count">{{ Math.max(0, Math.ceil((100 - store.calibrationProgress) / 12.5)) }}</span>
        <p>保持舒适的坐姿，不要移动</p>
        <div class="calibration-track"><i :style="{ width: store.calibrationProgress + '%' }" /></div>
      </div>
      <Transition name="fun">
        <div v-if="store.funMoment" class="fun-moment" role="status" aria-live="polite" aria-atomic="true">
          <span class="fun-emoji" aria-hidden="true">{{ store.funMoment.emoji }}</span>
          <div><strong>{{ store.funMoment.title }}</strong></div>
          <button class="icon-button" aria-label="关闭" @click="store.dismissFun"><X :size="16" /></button>
        </div>
      </Transition>

      <span v-if="!store.running && store.phase !== 'paused'" class="stage-privacy"><ShieldCheck :size="14" />画面只在本机处理</span>
      <div class="hud-bottom">
        <p v-if="!store.stream && store.phase === 'idle' && !store.demo" class="stage-caption">{{ store.settings.view === 'front' ? '正面机位：头部与双肩完整入镜' : '侧面机位：耳朵与肩膀应在同一条竖线上' }}</p>
        <div v-if="store.phase === 'idle' && !store.busy" class="hud-actions">
          <button type="button" class="stage-button stage-cta" @click="store.startCamera()"><Play :size="18" />开始监测</button>
        </div>
        <div v-else-if="store.running || store.phase === 'paused' || store.busy" class="hud-actions" role="group" aria-label="监测控制">
          <button v-if="!store.busy" type="button" class="stage-button" :class="{ 'stage-cta': store.phase === 'paused' }" @click="store.phase === 'paused' ? store.resume() : store.pause()">
            <Play v-if="store.phase === 'paused'" :size="18" /><Pause v-else :size="18" />{{ store.phase === 'paused' ? '继续监测' : '暂停监测' }}
          </button>
          <button type="button" class="stage-button stage-danger" @click="store.endSession"><Square :size="15" />{{ store.busy ? '取消启动' : '结束监测' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>
