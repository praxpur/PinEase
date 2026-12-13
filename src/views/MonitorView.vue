<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { ArrowUpRight, Pause, ScanLine, Check, ChevronRight, CircleHelp, Info } from 'lucide-vue-next'
import { useMonitorStore } from '@/stores/monitor'
import { clock, duration } from '@/lib/format'
import CameraPreview from '@/components/CameraPreview.vue'
import PomodoroCard from '@/components/PomodoroCard.vue'
import ScoreRing from '@/components/ScoreRing.vue'
import EvaluationPanel from '@/components/EvaluationPanel.vue'
const store = useMonitorStore()
const evaluationOpen = ref(false)
const isDevelopment = import.meta.env.DEV
const debugOpen = ref(false)
watch([debugOpen, () => store.running, () => store.demo, () => store.evaluationActive], () => {
  store.debugMode = isDevelopment && debugOpen.value && store.running && !store.demo && !store.evaluationActive
}, { flush: 'sync' })
watch(() => store.evaluationActive, (active) => { if (active) debugOpen.value = false })
onUnmounted(() => { store.debugMode = false })
const DEBUG_TAGS = ['自由调试', '正常', '仰头', '低头', '歪头(左)', '歪头(右)', '转头(左)', '转头(右)', '驼背', '高低肩'] as const

function selectDebugTag(tag: string) {
  store.testActionTag = tag
}

const debugMetrics = computed(() => {
  const f = store.feature
  const b = store.profile?.baseline
  if (!f || !b) return []
  const fmt = (val: number | null | undefined, suffix = '') => typeof val === 'number' && Number.isFinite(val) ? `${val >= 0 ? '+' : ''}${val.toFixed(1)}${suffix}` : '—'
  const dPitch = f.headPitch != null && b.headPitch != null ? f.headPitch - b.headPitch : null
  const dTilt = f.headTilt != null && b.headTilt != null ? f.headTilt - b.headTilt : null
  const nComp = f.neckHeight != null && b.neckHeight != null && b.neckHeight > 0.05 ? (1 - f.neckHeight / b.neckHeight) * 100 : null
  const dShldr = f.shoulders - b.shoulders
  const dDrop = (f.drop - b.drop) * 100
  const dShift = (f.shift - b.shift) * 100
  const closer = b.scale > 0.08 ? (f.scale / b.scale - 1) * 100 : null
  return [
    { label: '俯仰角差 (仰<-15° / 低>15°)', value: fmt(dPitch, '°') },
    { label: '双耳歪头差 (|歪|>8.5°)', value: fmt(dTilt, '°') },
    { label: '头颈压缩率 (驼背>11%)', value: fmt(nComp, '%') },
    { label: '高低肩差 (|肩|>4.8°)', value: fmt(dShldr, '°') },
    { label: '鼻肩下沉差 (drop)', value: fmt(dDrop, '%') },
    { label: '鼻肩横移差 (shift)', value: fmt(dShift, '%') },
    { label: '画面远近差 (closer)', value: fmt(closer, '%') },
  ]
})
watch(() => store.phase, (phase, previous) => {
  if (phase === 'ready' || phase === 'monitoring' && (previous === 'idle' || previous === 'loading')) {
    requestAnimationFrame(() => document.querySelector('.monitor-layout')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' }))
  }
})
const postureCoverage = computed(() => {
  const baseline = store.profile?.baseline
  if (!baseline) return ''
  const head = baseline.headPitch == null ? '鼻耳参考不足，俯仰未启用' : '抬头 / 低头'
  if (store.profile?.view === 'front') {
    const tilt = baseline.headTilt == null ? '歪头兜底 · 高低肩' : '歪头 · 高低肩'
    const slouch = baseline.neckHeight == null ? '前倾驼背 · 屏幕距离' : '含胸驼背 · 屏幕距离'
    return `${head} · ${tilt} · ${slouch}`
  }
  const sideSlouch = baseline.neckHeight == null ? '头颈角度' : '含胸驼背 · 头颈角度'
  return `${head} · ${sideSlouch}`
})
const lightingDescription = computed(() => {
  const l = store.lighting
  if (l.status === 'dark') return l.boostApplied ? `环境偏暗（亮度 ${l.luma}）· 已启用暗光提亮补偿` : `环境偏暗（亮度 ${l.luma}）· 建议补充桌面照明`
  if (l.status === 'backlit') return l.boostApplied ? `检测到逆光（中心 ${l.centerLuma} / 背景 ${l.edgeLuma}）· 已增强暗部` : `检测到逆光 · 建议避开背后强光`
  return `光线良好（亮度 ${l.luma}）`
})
const channelLabels = {
  headPitch: '头部俯仰', headTilt: '头部歪斜', neckHeight: '头颈高度',
  neckAngle: '头颈角度', shoulderTilt: '高低肩倾角',
  headShift: '头部横移', proximity: '画面尺度', faceSupport: '手托脸',
} as const
const channelStatus = { normal: '未见偏离', bad: '偏离参考', unknown: '暂不可判断', disabled: '未启用' } as const
const channelDetails = computed(() => store.displayChannels
  ? Object.entries(store.displayChannels)
    .filter(([key, result]) => !(store.profile?.view === 'front' && key === 'neckAngle' && result.status === 'disabled'))
    .map(([key, result]) => ({
      label: channelLabels[key as keyof typeof channelLabels], status: result.status,
      text: key === 'faceSupport' && result.status === 'bad' ? '手靠近下半脸' : channelStatus[result.status],
      score: result.landmarkScore,
    }))
  : [])
const fatigueLabels = {
  waiting: '正在积累观察', insufficient: '观察不足', low: '疲劳迹象较少',
  moderate: '观察到一些疲劳迹象', high: '疲劳迹象较多',
} as const
const heading = computed(() => store.phase === 'idle' ? '坐姿监测' : store.demo ? '演示监测' : store.phase === 'paused' ? '监测已暂停' : store.phase === 'ready' ? '准备校准' : store.phase === 'calibrating' ? '正在校准参考坐姿' : store.phase === 'loading' ? '正在准备' : '坐姿监测')
const statusDescription = computed(() => {
  if (store.phase === 'idle') return '先用几秒钟建立你的参考坐姿，之后坐姿持续偏离时才会提醒。'
  if (store.phase === 'loading') return '首次准备需要加载识别模型，可能要等几秒。画面只在本机处理。'
  if (store.phase === 'calibrating') return store.settings.view === 'side'
    ? '保持舒适坐姿，让同一侧的鼻子、耳朵与肩膀稳定入镜。'
    : '保持舒适坐姿，让鼻子、双耳与双肩稳定入镜。'
  if (store.phase === 'paused') return '摄像头已关闭，点击“继续监测”恢复。'
  if (store.demo) return '这是模拟的监测过程，不会打开摄像头，也不会写入真实历史。'
  return store.displayReason
})
</script>

<template>
  <div class="page-enter">
    <section class="page-head">
      <div>
        <h1>{{ heading }}</h1>
        <p v-if="store.phase === 'idle'" class="page-sub">通过摄像头在本机识别头部与肩膀的位置，偏离你的参考坐姿时给出提醒。画面不会上传，也不会保存。</p>
      </div>
      <div class="page-actions">
        <button v-if="!store.demo || store.evaluationResult" type="button" class="small-button" :aria-expanded="evaluationOpen"
          :disabled="store.evaluationActive" @click="evaluationOpen = !evaluationOpen">
          {{ evaluationOpen ? '收起实机评测' : '实机评测' }}
        </button>
        <button v-if="isDevelopment && store.running && !store.demo && !store.evaluationActive" type="button" class="small-button" :aria-pressed="debugOpen" :class="{ active: debugOpen }" @click="debugOpen = !debugOpen">
          {{ debugOpen ? '收起姿态调试' : '姿态调试' }}
        </button>
      </div>
    </section>

    <div v-if="store.error" role="alert" class="notice error-notice"><CircleHelp :size="20" /><div><strong>暂时无法开始</strong><p>{{ store.error }}</p></div></div>
    <div v-if="store.storageWarning" class="notice">{{ store.storageWarning }}</div>

    <EvaluationPanel v-if="evaluationOpen || store.evaluationActive" />
    <div v-if="isDevelopment && store.running && !store.demo && debugOpen && !store.evaluationActive" class="debug-panel">
      <div class="debug-head">
        <div>
          <strong>姿态调试（已记录 {{ store.telemetryCount }} 帧，当前标签：{{ store.testActionTag }}）</strong>
          <div class="segmented debug-tags">
            <button v-for="tag in DEBUG_TAGS" :key="tag" type="button" :aria-pressed="store.testActionTag === tag" :class="{ selected: store.testActionTag === tag }" @click="selectDebugTag(tag)">{{ tag }}</button>
          </div>
        </div>
        <div>
          <button type="button" class="text-button" @click="store.clearTelemetryLog">清空日志</button>
          <button type="button" class="text-button" @click="debugOpen = false">收起</button>
        </div>
      </div>
      <div class="debug-state">
        <span><strong>即时状态（未防抖）：</strong>{{ store.state }} · {{ store.reason }}</span>
        <span><strong>展示状态（防抖后）：</strong>{{ store.displayState }} · {{ store.displayReason }}</span>
      </div>
      <div v-if="debugMetrics.length" class="debug-metrics">
        <div v-for="m in debugMetrics" :key="m.label"><span>{{ m.label }}</span><strong>{{ m.value }}</strong></div>
      </div>
    </div>

    <section v-show="!store.evaluationBlind" class="monitor-layout">
      <CameraPreview />
      <aside class="session-panel">
        <div class="panel-kicker">
          <span>当前状态</span>
          <span v-if="store.demo" class="demo-badge">模拟数据</span>
          <span v-else-if="store.running" class="live-chip"><i class="status-dot on" />监测中</span>
        </div>
        <div class="state-block">
          <div class="state-symbol" :class="store.stateColor"><Check v-if="store.displayState === 'normal' && store.phase === 'monitoring'" :size="24" :stroke-width="2" /><Pause v-else-if="store.phase === 'paused'" :size="22" :stroke-width="2" /><ScanLine v-else :size="22" :stroke-width="1.75" /></div>
          <div>
            <h2 class="state-title">{{ store.stateLabel }}</h2>
            <p class="state-description">{{ statusDescription }}</p>
          </div>
        </div>
        <div class="session-time"><span>本次有效监测</span><strong>{{ clock(store.elapsed) }}</strong></div>
        <div v-if="store.settings.headPoseEnabled && store.phase === 'monitoring' && !store.demo" class="head-pose-info" role="status">
          <strong>人脸头姿参考（实验）</strong>
          <p v-if="!store.headPoseAvailable">人脸模型不可用，坐姿监测继续。</p>
          <p v-else-if="!store.profile?.faceBaseline">请重新校准，并让人脸持续清晰入镜。</p>
          <p v-else-if="!store.headPoseDelta">当前人脸不清晰或未匹配，暂不可判断。</p>
          <p v-else>相对参考：俯仰 {{ store.headPoseDelta.pitch.toFixed(0) }}° · 左右转动 {{ store.headPoseDelta.yaw.toFixed(0) }}° · 歪斜 {{ store.headPoseDelta.roll.toFixed(0) }}°</p>
          <p>角度方向及效果待真人验证，不触发提醒。</p>
        </div>
        <div v-if="store.settings.fatigueEnabled && !store.demo" class="head-pose-info">
          <strong>疲劳迹象（实验）</strong>
          <p v-if="store.settings.view !== 'front'">请切换到正面模式。</p>
          <p v-else-if="store.phase !== 'monitoring'">开始监测并完成校准后估算。</p>
          <p v-else-if="!store.yawnAvailable">人脸模型暂不可用。</p>
          <template v-else>
            <p>{{ fatigueLabels[store.fatigueEstimate?.level ?? 'waiting'] }}<template v-if="store.fatigueEstimate?.score != null"> · {{ store.fatigueEstimate.score }} / 100</template></p>
            <p v-if="store.fatigueEstimate?.score != null">近 1 分钟长闭眼 {{ store.fatigueEstimate.longClosures }} 次 · 近 5 分钟哈欠 {{ store.fatigueEstimate.yawns }} 次</p>
            <p v-else-if="store.fatigueEstimate">眼部已观察 {{ store.fatigueEstimate.eyeSeconds }} 秒 · 嘴部已观察 {{ store.fatigueEstimate.mouthSeconds }} 秒</p>
          </template>
        </div>
        <p v-if="store.phase === 'calibrating'" class="sample-note">已收集 {{ store.calibrationSamples }} 个有效样本</p>
        <div v-else-if="store.phase === 'ready'" class="setup-note"><Info :size="18" /><p>{{ store.settings.view === 'front' ? '让鼻子、双耳与双肩进入画面，舒适地坐好后开始校准。' : '让摄像头看清同一侧的鼻子、耳朵与肩膀，舒适地坐好后开始校准。' }}</p></div>
        <div v-else-if="store.running && !store.demo" class="signal-line"><span class="status-dot" :class="store.displayQuality >= 0.55 ? 'on' : ''" />{{ store.displayQuality >= 0.55 ? '关键点清晰' : '等待清晰画面' }}<span>{{ store.settings.view === 'front' ? '正面参考' : '侧面参考' }}</span></div>
        <details v-if="store.running && !store.demo" class="channel-details">
          <summary>检测详情</summary>
          <p>{{ lightingDescription }}</p>
          <p v-if="store.phase === 'monitoring'">识别模型：{{ store.engine }}<template v-if="store.performanceStats.samples"> · 推理 p50 {{ store.performanceStats.p50Ms }}ms / p95 {{ store.performanceStats.p95Ms }}ms</template></p>
          <p v-if="store.phase === 'monitoring'">{{ postureCoverage }}</p>
          <ul v-if="store.phase === 'monitoring' && channelDetails.length"><li v-for="item in channelDetails" :key="item.label"><span>{{ item.label }}</span><strong :class="item.status">{{ item.text }}<small v-if="item.score !== null"> · 点位分数 {{ item.score.toFixed(2) }}</small></strong></li></ul>
          <p v-if="store.phase === 'monitoring' && channelDetails.length">点位分数来自模型可见度/存在度，不表示姿态判断正确率。提醒按综合规则判断。</p>
        </details>
        <button v-if="store.phase === 'ready'" class="button button-primary calibration-button" @click="store.beginCalibration"><ScanLine :size="16" />开始 8 秒校准</button>
        <button v-if="store.phase === 'monitoring' && !store.demo" class="recalibrate-button" @click="store.beginCalibration"><ScanLine :size="16" />重新校准<ChevronRight :size="16" /></button>
      </aside>
    </section>

    <div v-if="store.demo && store.phase !== 'idle'" class="demo-controller">
      <div><strong>切换演示状态</strong><span>模拟画面；偏离状态持续一段时间后才会提醒</span></div>
      <div class="segmented"><button :aria-pressed="store.demoPose === 'normal'" :class="{ selected: store.demoPose === 'normal' }" @click="store.demoPose = 'normal'">舒适坐姿</button><button :aria-pressed="store.demoPose === 'bad'" :class="{ selected: store.demoPose === 'bad' }" @click="store.demoPose = 'bad'">持续低头</button><button :aria-pressed="store.demoPose === 'absent'" :class="{ selected: store.demoPose === 'absent' }" @click="store.demoPose = 'absent'">离开座位</button></div>
    </div>

    <PomodoroCard v-if="store.settings.pomodoroEnabled" />

    <section v-show="!store.evaluationBlind" class="today-section">
      <div class="section-title-row"><h2>今日概览</h2><RouterLink to="/history" class="text-link">查看历史<ArrowUpRight :size="15" /></RouterLink></div>
      <div class="summary-band" role="group" aria-label="今日概览">
        <ScoreRing :value="store.today.score ?? null" :grade="store.today.grade" label="今日评分" />
        <div class="summary-metrics">
          <div><span class="metric-label">有效监测</span><strong>{{ duration(store.today.effectiveSeconds) }}</strong><p>仅统计清晰识别的在座时间</p></div>
          <div><span class="metric-label">参考坐姿占比</span><strong>{{ store.today.ratio === null ? '—' : Math.round(store.today.ratio * 100) }}<small v-if="store.today.ratio !== null">%</small></strong><p>正常时长 / 有效监测时长</p></div>
          <div><span class="metric-label">提醒次数</span><strong>{{ store.today.reminders }}<small> 次</small></strong><p>姿态、休息与护眼提醒</p></div>
          <div v-if="store.settings.yawnEnabled && !store.demo"><span class="metric-label">最近 5 分钟哈欠</span><strong>{{ store.phase === 'monitoring' && store.yawnAvailable ? store.yawnCount : '—' }}<small v-if="store.phase === 'monitoring' && store.yawnAvailable"> 次</small></strong><p>{{ store.yawnStatus }}</p></div>
          <div v-if="store.settings.blinkEnabled"><span class="metric-label">眨眼参考频率</span><strong>{{ store.blinkRate === null ? '—' : store.blinkRate }}<small v-if="store.blinkRate !== null"> 次/分</small></strong><p>{{ store.blinkAvailable ? store.blinkStatus : '开启真实监测后开始采集' }}（已识别 {{ store.blinkCount }} 次，有效观察 {{ store.blinkObservedSeconds }} 秒）</p></div>
        </div>
      </div>
      <p v-if="store.demo" class="demo-footnote">当前展示的是演示数据，与真实记录分开。</p>
    </section>

    <section v-if="store.phase === 'idle'" class="how-section">
      <div class="section-title-row"><h2>使用方法</h2></div>
      <ol class="how-steps">
        <li><span class="step-number">1</span><div><h3>校准参考坐姿</h3><p>按平时舒适的姿势坐好并点击校准，软件会记录你在当前机位下的基准。</p></div></li>
        <li><span class="step-number">2</span><div><h3>正常工作</h3><p>坐姿持续偏离基准超过设定时间才会提醒，短暂的动作不会打扰你。</p></div></li>
        <li><span class="step-number">3</span><div><h3>查看记录</h3><p>在历史页查看每天的坐姿占比、提醒次数和趋势。</p></div></li>
      </ol>
    </section>
    <p class="closing-note">看不清、离座和暂停的时间不计入有效监测。</p>
  </div>
</template>
