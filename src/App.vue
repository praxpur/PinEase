<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { ArrowUpRight, Info, X, ShieldCheck, Expand, Leaf, Eye, Minus, Square } from 'lucide-vue-next'
import { useMonitorStore } from '@/stores/monitor'
import { clock } from '@/lib/format'
import AppDialog from '@/components/ui/AppDialog.vue'
import NavIcon from '@/components/NavIcon.vue'
const store = useMonitorStore()
const showWindowControls = window.pineaseDesktop?.windowControls === true
const desktopUnsubscribe = ref<(() => void) | null>(null)
const privacy = ref(false)
const installPrompt = shallowInstall()
function shallowInstall() { return ref<(Event & { prompt: () => Promise<void> }) | null>(null) }
const restTitle = computed(() => store.restKind === 'posture' ? '调整一下坐姿' : '休息一会儿')
const exercisePrompt = computed(() => {
  if (store.exerciseStep === 'left') return '第 1 步 / 共 3 步：缓慢向左转头或轻柔侧倾，舒展右侧颈部'
  if (store.exerciseStep === 'right') return '第 2 步 / 共 3 步：缓慢向右转头或轻柔侧倾，舒展左侧颈部'
  if (store.exerciseStep === 'up') return '第 3 步 / 共 3 步：轻轻抬头挺胸，深呼吸放松双肩'
  return '颈部舒展已完成'
})
onMounted(() => {
  void store.init()
  if (window.pineaseDesktop?.isDesktop) {
    desktopUnsubscribe.value = window.pineaseDesktop.onCommand((command) => { void store.handleDesktopCommand(command) })
    watch(() => store.phase, (phase) => window.pineaseDesktop?.setState(phase === 'monitoring' || phase === 'ready' || phase === 'calibrating' ? 'running' : phase === 'paused' ? 'paused' : 'idle'), { immediate: true })
  }
  if (!window.pineaseDesktop?.isDesktop) window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installPrompt.value = event as Event & { prompt: () => Promise<void> } })
})
onBeforeUnmount(() => desktopUnsubscribe.value?.())
async function install() { await installPrompt.value?.prompt(); installPrompt.value = null }
function minimizeDesktopWindow() { window.pineaseDesktop?.minimizeWindow?.() }
function toggleMaximizeDesktopWindow() { window.pineaseDesktop?.toggleMaximizeWindow?.() }
function closeDesktopWindow() { window.pineaseDesktop?.closeWindow?.() }
async function fullscreen() {
  try { await document.documentElement.requestFullscreen() } catch { store.announce('无法进入全屏', '浏览器没有开启全屏，可以继续在当前页面休息。') }
}
</script>

<template>
  <a href="#main-content" class="skip-link">跳转到内容</a>
  <div v-if="showWindowControls" class="desktop-window-bar" data-tauri-drag-region>
    <div class="desktop-window-controls" role="group" aria-label="窗口控制">
      <button type="button" class="desktop-win-btn" title="最小化" aria-label="最小化" @click="minimizeDesktopWindow"><Minus :size="13" /></button>
      <button type="button" class="desktop-win-btn" title="最大化或还原" aria-label="最大化或还原" @click="toggleMaximizeDesktopWindow"><Square :size="11" /></button>
      <button type="button" class="desktop-win-btn close" title="最小化到托盘" aria-label="最小化到托盘" @click="closeDesktopWindow"><X :size="14" /></button>
    </div>
  </div>
  <div class="app-shell">
    <aside class="sidebar" :data-tauri-drag-region="store.desktopRuntime ? '' : undefined">
      <RouterLink to="/" class="brand" aria-label="PinEase 青松坐姿首页">
        <span class="brand-mark"><svg width="26" height="32" viewBox="0 0 28 36" fill="none" aria-hidden="true"><path d="M14 32V10M14 4L5 17H10L3 26H25L18 17H23L14 4Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg></span>
        <span class="brand-name">PinEase<small>青松坐姿</small></span>
      </RouterLink>
      <nav class="main-nav" aria-label="主导航">
        <RouterLink to="/"><span class="nav-pill"><NavIcon name="monitor" /></span><span class="nav-label">监测</span></RouterLink>
        <RouterLink to="/history"><span class="nav-pill"><NavIcon name="history" /></span><span class="nav-label">历史</span></RouterLink>
        <RouterLink to="/settings"><span class="nav-pill"><NavIcon name="settings" /></span><span class="nav-label">设置</span></RouterLink>
      </nav>
      <div class="sidebar-foot">
        <div v-if="store.demo" class="rail-status" title="演示模式：使用模拟数据"><span class="demo-badge">演示</span></div>
        <div v-else-if="store.running" class="rail-status live" title="正在监测"><span class="status-dot on" /><span>监测中</span></div>
        <div v-else class="rail-status" title="本地运行，画面不上传"><ShieldCheck :size="18" /><span>本地运行</span></div>
        <button class="rail-button eye-care-toggle" :class="{ active: store.eyeCareActive }" :aria-pressed="store.eyeCareActive" title="切换柔和护眼暖光" @click="store.toggleEyeCare()"><span class="rail-icon"><Eye :size="20" /></span><span>{{ store.eyeCareActive ? '护眼已开' : '护眼' }}</span></button>
        <button v-if="installPrompt && !store.desktopRuntime" class="rail-button install-button" title="安装到桌面" @click="install"><span class="rail-icon"><ArrowUpRight :size="20" /></span><span>安装</span></button>
        <button class="rail-button" title="隐私与数据" @click="privacy = true"><span class="rail-icon"><Info :size="20" /></span><span>隐私</span></button>
      </div>
    </aside>
    <div class="main-area">
      <header class="mobile-bar">
        <RouterLink to="/" class="brand" aria-label="PinEase 青松坐姿首页"><span class="brand-mark"><svg width="22" height="28" viewBox="0 0 28 36" fill="none" aria-hidden="true"><path d="M14 32V10M14 4L5 17H10L3 26H25L18 17H23L14 4Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg></span><span class="brand-name">PinEase</span></RouterLink>
        <div class="mobile-bar-tools">
          <span v-if="store.demo" class="demo-badge">演示</span>
          <span v-else-if="store.running" class="live-chip"><i class="status-dot on" />监测中</span>
          <button class="small-button eye-care-toggle" :class="{ active: store.eyeCareActive }" :aria-pressed="store.eyeCareActive" @click="store.toggleEyeCare()"><Eye :size="16" />护眼</button>
          <button class="small-button" aria-label="隐私与数据" @click="privacy = true"><Info :size="16" /></button>
        </div>
      </header>
      <main id="main-content" class="main-content"><RouterView /></main>
    </div>
  </div>
  <Transition name="toast">
    <div v-if="store.toast && !store.evaluationBlind" class="toast-message" :class="store.toast.kind" role="status" aria-live="polite"><Leaf :size="20" :stroke-width="1.75" /><div><strong>{{ store.toast.title }}</strong><p v-if="store.toast.message">{{ store.toast.message }}</p></div><button class="icon-button" aria-label="关闭提醒" @click="store.dismissToast"><X :size="16" /></button></div>
  </Transition>
  <AppDialog :open="privacy" title="隐私与数据" description="摄像头画面只在本机处理。" @update:open="privacy = $event">
    <div class="privacy-detail"><h3>画面与关键点</h3><p>摄像头画面和逐帧关键点只用于本机识别，不录制、不保存，也不会上传服务器。</p><h3>保存的内容</h3><p>参考坐姿的汇总参数、设置、状态区间和提醒记录保存在本机。清除应用数据会移除它们，可以先导出备份。</p><h3>运行方式</h3><p>{{ store.desktopRuntime ? 'Windows 应用最小化到托盘后仍可监测；电脑锁定或睡眠时暂停。' : '网页切换到后台会暂停并关闭摄像头，回到页面后需手动继续。' }}休息画面只作用于本应用，不会调节其他软件或系统亮度。</p><h3>声明</h3><p>PinEase 是人体工学习惯提醒工具，不用于医疗诊断。</p><h3>权限</h3><p>开始前需要你授权摄像头；暂停或结束监测会关闭设备。{{ store.desktopRuntime ? '桌面版提供应用内提醒。' : '声音和浏览器通知需要你自行开启。' }}</p></div>
  </AppDialog>
  <AppDialog :open="store.restOpen && !store.evaluationBlind" :title="restTitle" :description="store.restKind === 'posture' ? '放松肩膀，回到参考坐姿。坐姿恢复后，这个页面会自动关闭。' : '离开屏幕活动一下，看看远处。准备好后可以随时返回。'" @update:open="store.closeRest()">
    <div class="rest-content">
      <Leaf :size="36" :stroke-width="1.5" />
      <span class="rest-clock">{{ clock(store.restRemaining) }}</span>
      <div v-if="!store.exerciseActive" class="exercise-Launcher">
        <button class="small-button" @click="store.startNeckExercise()">开始 30 秒颈部舒展</button>
      </div>
      <div v-else class="neck-exercise-card" role="status">
        <strong>颈部舒展引导</strong>
        <p>{{ exercisePrompt }}</p>
        <div class="exercise-progress-bar"><div class="exercise-progress-fill" :style="{ width: store.exerciseProgress + '%' }" /></div>
      </div>
    </div>
    <div class="dialog-actions"><button class="button button-outline" @click="fullscreen"><Expand :size="15" />进入全屏</button><button class="button button-primary" @click="store.closeRest">返回监测</button></div>
  </AppDialog>
</template>
