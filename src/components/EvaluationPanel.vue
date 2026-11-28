<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ACTION_LABELS, type ActionLabel, type EvaluationSetup, type ViewPosition } from '@/domain/evaluation'
import { useMonitorStore } from '@/stores/monitor'

const store = useMonitorStore()
const participant = ref('')
const device = ref('')
const revision = ref('')
const position = ref<ViewPosition>('front')
const light = ref<EvaluationSetup['light']>('normal')
const mode = ref<EvaluationSetup['mode']>('scripted')
const bypassCooldown = ref(true)
const selectedAction = ref<ActionLabel>('normal')
const failure = ref('')
const availableActions = computed(() => {
  const actions: ActionLabel[] = ['normal', 'lower_head', 'raise_head', 'slouch', 'face_support']
  if (position.value === 'front') actions.push('head_tilt', 'uneven_shoulders', 'lean_side', 'closer')
  else actions.push('neck_forward')
  actions.push('short_motion', 'occluded', 'away')
  if (store.settings.yawnEnabled) actions.push('yawn', 'yawn_control')
  return actions
})
const waitingForExport = computed(() => !!store.evaluationResult && !store.evaluationExported)
const canStart = computed(() => store.phase === 'monitoring' && store.state === 'normal' && !store.demo && !waitingForExport.value)

watch(() => store.settings.view, (view) => { position.value = view === 'front' ? 'front' : 'left' }, { immediate: true })
watch(availableActions, (actions) => { if (!actions.includes(selectedAction.value)) selectedAction.value = 'normal' })

function start() {
  failure.value = ''
  if (!/^[A-Za-z0-9_-]{1,24}$/.test(participant.value)) {
    failure.value = '请使用字母、数字、短横线或下划线填写匿名编号。'
    return
  }
  if (!store.startEvaluation({
    participant: participant.value, device: device.value, revision: revision.value,
    position: position.value, light: light.value, mode: mode.value, bypassCooldown: bypassCooldown.value,
  })) failure.value = '请等到校准完成、参考坐姿稳定且画面更新后，再开始评测。'
}

function mark() {
  store.toggleEvaluationMark(selectedAction.value)
}

function onKeydown(event: KeyboardEvent) {
  if (!store.evaluationActive || event.code !== 'KeyM' || event.repeat || event.isComposing
    || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented
    || (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable]'))) return
  event.preventDefault()
  mark()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <section class="debug-panel evaluation-panel" aria-label="实机评测">
    <h2>实机评测</h2>
    <form v-if="!store.evaluationActive" @submit.prevent="start">
      <div class="evaluation-fields">
        <label>匿名编号<input v-model.trim="participant" placeholder="P01" maxlength="24" required /></label>
        <label>设备代号<input v-model.trim="device" placeholder="机房 PC-01" maxlength="60" required /></label>
        <label>代码版本<input v-model.trim="revision" placeholder="Git 短提交号或构建代号" maxlength="60" required /></label>
        <label>摄像头机位
          <select v-model="position">
            <option v-if="store.settings.view === 'front'" value="front">正面</option>
            <template v-else><option value="left">从被测者左侧拍</option><option value="right">从被测者右侧拍</option></template>
          </select>
        </label>
        <label>环境光
          <select v-model="light"><option value="normal">正常光</option><option value="dark">暗光</option><option value="backlit">逆光</option></select>
        </label>
        <label>测试类型
          <select v-model="mode"><option value="scripted">动作脚本</option><option value="natural">自然学习</option></select>
        </label>
      </div>
      <label v-if="mode === 'scripted'" class="evaluation-check">
        <input v-model="bypassCooldown" type="checkbox" />
        动作脚本中每次确认可提醒一次，跳过提醒冷却
      </label>
      <p v-if="failure" role="alert">{{ failure }}</p>
      <p v-if="waitingForExport" role="status">请先导出已结束的这轮，再开始下一轮。</p>
      <p v-else-if="!canStart">先开始真实监测并完成校准，等状态恢复正常后开始。</p>
      <button class="button button-primary" type="submit" :disabled="!canStart">开始评测</button>
    </form>

    <div v-else class="evaluation-controls">
      <label>人工观察到的动作
        <select v-model="selectedAction" :disabled="store.evaluationMark !== null">
          <option v-for="action in availableActions" :key="action" :value="action">{{ ACTION_LABELS[action] }}</option>
        </select>
      </label>
      <div class="evaluation-actions">
        <button class="button button-primary" type="button" @click="mark">
          {{ store.evaluationMark ? '结束标注' : '开始标注' }} <kbd>M</kbd>
        </button>
        <button class="small-button" type="button" @click="store.stopEvaluation()">结束评测</button>
      </div>
      <p role="status">{{ store.evaluationMark ? '正在标注 ' + ACTION_LABELS[store.evaluationMark] : '等待标注' }} · 已完成 {{ store.evaluationMarkCount }} 段</p>
      <p v-if="store.evaluationMark">结束本轮前请先结束这段标注，否则本段将记为中断。</p>
      <label class="evaluation-check"><input v-model="store.evaluationBlind" type="checkbox" />隐藏姿态预测与页面提示</label>
    </div>

    <div v-if="store.evaluationResult" class="evaluation-actions">
      <span>{{ store.evaluationResult.interrupted ? '本轮中断，已记录的部分可以导出' : '本轮已结束' }} · {{ store.evaluationResult.truth.length }} 段标注</span>
      <button class="small-button" type="button" @click="store.exportEvaluationRun">导出本轮 JSON</button>
    </div>
  </section>
</template>

<style scoped>
.evaluation-panel h2 { margin: 0; font-size: 16px; }
.evaluation-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
.evaluation-panel label:not(.evaluation-check) { display: grid; gap: 4px; }
.evaluation-panel input:not([type="checkbox"]), .evaluation-panel select {
  width: 100%; min-height: 34px; padding: 4px 8px; border: 1px solid var(--line-strong);
  border-radius: 8px; background: var(--surface-2); color: var(--text);
}
.evaluation-check, .evaluation-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 10px; }
.evaluation-panel p { margin: 8px 0; }
.evaluation-controls > label:first-child { max-width: 260px; }
.evaluation-panel form > .button { margin-top: 10px; }
.evaluation-panel button:disabled { opacity: .55; cursor: default; }
.evaluation-panel kbd { font: inherit; opacity: .7; }
</style>
