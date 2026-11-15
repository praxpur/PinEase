<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowDownToLine, ArrowUpRight, ChevronRight, Clock3, Leaf } from 'lucide-vue-next'
import { useMonitorStore } from '@/stores/monitor'
import { computeHealthScore, dailyStats, dateLabel, duration, localDay, shortTime } from '@/lib/format'
import type { SessionRecord } from '@/domain/types'
import AppDialog from '@/components/ui/AppDialog.vue'
import TrendChart from '@/components/TrendChart.vue'
import ScoreRing from '@/components/ScoreRing.vue'
const store = useMonitorStore()
const days = ref<7 | 30>(7)
const details = ref<SessionRecord | null>(null)
const visibleCount = ref(30)
const source = computed(() => store.realRecords)
const showAllDays = ref(false)
watch(days, () => { visibleCount.value = 30; showAllDays.value = false })
const stats = computed(() => dailyStats(source.value, days.value))
const summary = computed(() => {
  const effective = stats.value.reduce((sum, s) => sum + s.effectiveSeconds, 0)
  const good = stats.value.reduce((sum, s) => sum + s.goodSeconds, 0)
  const bad = stats.value.reduce((sum, s) => sum + s.badSeconds, 0)
  const reminders = stats.value.reduce((sum, s) => sum + s.reminders, 0)
  const { score, grade } = computeHealthScore(good, bad, reminders)
  return { effective, ratio: effective ? Math.round(good / effective * 100) : null, reminders, activeDays: stats.value.filter((s) => s.effectiveSeconds > 0).length, score, grade }
})
const heatCells = computed(() => stats.value.map((day) => {
  const percent = day.ratio === null ? null : Math.round(day.ratio * 100)
  const level = day.effectiveSeconds <= 0 || percent === null ? 0 : percent < 50 ? 1 : percent < 70 ? 2 : percent < 85 ? 3 : 4
  const label = dateLabel(day.date)
  const text = level === 0 ? label + '：没有有效监测' : label + '：参考坐姿 ' + percent + '%，有效监测 ' + duration(day.effectiveSeconds) + '，提醒 ' + day.reminders + ' 次'
  return { date: day.date, day: String(Number(day.date.split('-')[2])), level, text }
}))
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const dayRows = computed(() => {
  const peak = Math.max(...stats.value.map((d) => d.goodSeconds + d.badSeconds), 1)
  return stats.value.map((day) => {
    const percent = day.ratio === null ? null : Math.round(day.ratio * 100)
    const tone = day.effectiveSeconds <= 0 || percent === null ? 'empty' : percent >= 85 ? 'good' : percent >= 70 ? 'steady' : 'warn'
    return {
      date: day.date,
      label: dateLabel(day.date),
      weekday: WEEKDAYS[new Date(day.date + 'T00:00:00').getDay()],
      goodMinutes: Math.round(day.goodSeconds / 60),
      badMinutes: Math.round(day.badSeconds / 60),
      effective: day.effectiveSeconds,
      goodWidth: day.goodSeconds / peak * 100,
      badWidth: day.badSeconds / peak * 100,
      percent, tone, reminders: day.reminders, grade: day.grade ?? null,
    }
  }).reverse()
})
const visibleDayRows = computed(() => showAllDays.value ? dayRows.value : dayRows.value.slice(0, 7))
const filteredRecords = computed(() => {
  const first = stats.value[0]?.date ?? localDay()
  const last = stats.value[stats.value.length - 1]?.date ?? localDay()
  return source.value.filter(s => s.segments.some(segment => localDay(segment.endedAt) >= first && localDay(segment.startedAt) <= last))
})
const visibleRecords = computed(() => filteredRecords.value.slice(0, visibleCount.value))
</script>

<template>
  <div class="page-enter">
    <header class="page-head">
      <div><h1>历史记录</h1><p class="page-sub">每天的坐姿占比、提醒次数和每一段监测的详情。</p></div>
      <div class="page-actions"><button class="button button-outline" :disabled="!store.realRecords.length" @click="store.exportCSV(days)"><ArrowDownToLine :size="16" />导出最近 {{ days }} 天</button></div>
    </header>
    <div class="history-toolbar">
      <div class="segmented"><button v-for="range in ([7, 30] as const)" :key="range" :class="{ selected: days === range }" :aria-pressed="days === range" @click="days = range">最近 {{ range }} 天</button></div>
    </div>
    <section class="summary-band compact" role="group" :aria-label="'最近 ' + days + ' 天概览'">
      <ScoreRing :value="summary.score ?? null" :grade="summary.grade" label="周期评分" />
      <div class="summary-metrics">
        <div><span class="metric-label">有效监测</span><strong>{{ duration(summary.effective) }}</strong></div>
        <div><span class="metric-label">参考坐姿占比</span><strong>{{ summary.ratio === null ? '—' : summary.ratio }}<small v-if="summary.ratio !== null">%</small></strong></div>
        <div><span class="metric-label">提醒次数</span><strong>{{ summary.reminders }}<small> 次</small></strong></div>
        <div><span class="metric-label">有记录的天数</span><strong>{{ summary.activeDays }}<small> 天</small></strong></div>
      </div>
    </section>
    <section class="heat-panel" aria-labelledby="heat-title">
      <div class="heat-head"><h2 id="heat-title">每日坐姿节奏</h2><span class="heat-legend"><span>偏离多</span><i class="heat-warn" /><i /><i /><i /><span>参考坐姿多</span></span></div>
      <div class="heat-grid" role="list">
        <div v-for="(cell, index) in heatCells" :key="cell.date" class="heat-cell" role="listitem">
          <div class="heat-block" :class="'level-' + cell.level" :title="cell.text" :aria-label="cell.text" />
          <small>{{ days === 7 || index % 5 === 0 ? cell.day : '' }}</small>
        </div>
      </div>
    </section>
    <section class="chart-grid">
      <div class="chart-panel"><div class="chart-heading"><h2>每日监测时长</h2><span>单位：分钟</span></div><div class="chart-legend"><i class="legend-dot green" />参考坐姿<i class="legend-dot amber" />偏离参考</div><TrendChart :stats="stats" /></div>
      <div class="chart-panel"><div class="chart-heading"><h2>参考坐姿占比</h2><span>有效监测期间</span></div><div class="chart-description">没有有效记录的日期留空</div><TrendChart :stats="stats" variant="ratio" /></div>
    </section>
    <section class="daily-section" aria-labelledby="daily-title">
      <div class="section-title-row"><h2 id="daily-title">每日明细</h2><span class="muted-text">最近一天在最上方</span></div>
      <div class="daily-table-wrap">
        <table class="daily-table">
          <caption class="sr-only">最近 {{ days }} 天每天的监测时长、参考坐姿占比和提醒次数</caption>
          <thead><tr><th scope="col">日期</th><th scope="col" class="col-bar">时长分布</th><th scope="col" class="col-split">参考 / 偏离</th><th scope="col" class="col-num">有效监测</th><th scope="col" class="col-num">坐姿占比</th><th scope="col" class="col-num col-remind">提醒</th></tr></thead>
          <tbody>
            <tr v-for="row in visibleDayRows" :key="row.date" :class="{ 'is-empty': row.tone === 'empty' }">
              <th scope="row"><strong>{{ row.label }}</strong><small>{{ row.weekday }}</small></th>
              <td class="col-bar"><div v-if="row.tone === 'empty'" class="day-bar empty" /><div v-else class="day-bar" :title="'参考坐姿 ' + row.goodMinutes + ' 分钟，偏离参考 ' + row.badMinutes + ' 分钟'"><i class="bar-good" :style="{ width: row.goodWidth + '%' }" /><i v-if="row.badMinutes > 0" class="bar-bad" :style="{ width: row.badWidth + '%' }" /></div></td>
              <td class="col-split"><template v-if="row.tone === 'empty'">—</template><template v-else><span class="split good">{{ row.goodMinutes }} 分</span><span class="split bad">{{ row.badMinutes }} 分</span></template></td>
              <td class="col-num">{{ row.tone === 'empty' ? '—' : duration(row.effective) }}</td>
              <td class="col-num"><span v-if="row.percent === null" class="muted-text">无记录</span><span v-else class="ratio-pill" :class="row.tone">{{ row.percent }}%<small v-if="row.grade">{{ row.grade }}</small></span></td>
              <td class="col-num col-remind">{{ row.tone === 'empty' ? '—' : row.reminders }}</td>
            </tr>
          </tbody>
        </table>
        <button v-if="dayRows.length > 7" type="button" class="table-toggle" :aria-expanded="showAllDays" @click="showAllDays = !showAllDays">{{ showAllDays ? '收起，只看最近 7 天' : '展开全部 ' + dayRows.length + ' 天' }}</button>
      </div>
    </section>
    <section class="records-section">
      <div class="section-title-row"><h2>监测记录</h2><span class="muted-text">显示 {{ visibleRecords.length }} / {{ filteredRecords.length }} 段</span></div>
      <div v-if="!visibleRecords.length" class="history-empty"><Leaf :size="30" :stroke-width="1.5" /><h3>还没有监测记录</h3><p>完成一次监测后，时长与提醒会显示在这里。</p><RouterLink to="/" class="text-link">去开始监测<ArrowUpRight :size="16" /></RouterLink></div>
      <div v-else class="records-table">
        <div class="record-table-head"><span>开始时间</span><span>有效时长</span><span>参考坐姿</span><span>提醒</span><span /></div>
        <button v-for="record in visibleRecords" :key="record.id" class="record-row" @click="details = record">
          <span><strong>{{ dateLabel(localDay(record.startedAt)) }}</strong><small>{{ shortTime(record.startedAt) }} · {{ record.view === 'front' ? '正面' : '侧面' }}{{ record.endedAt === null ? ' · 未结束' : '' }}</small></span>
          <span class="num">{{ duration(record.goodSeconds + record.badSeconds) }}</span>
          <span class="num">{{ record.goodSeconds + record.badSeconds > 0 ? Math.round(record.goodSeconds / (record.goodSeconds + record.badSeconds) * 100) + '%' : '—' }}</span>
          <span class="num">{{ record.reminders.length }} 次</span><ChevronRight :size="16" />
        </button>
      </div>
      <button v-if="visibleCount < filteredRecords.length" class="button button-outline records-more" @click="visibleCount += 30">加载更多记录</button>
      <p class="records-footnote">占比只按可靠识别的时长计算。未知、离座和暂停单独统计，不会被当作正常坐姿。</p>
    </section>

    <AppDialog :open="!!details" title="监测详情" description="记录只包含状态和统计数据，不包含摄像头画面。" @update:open="details = null">
      <template v-if="details">
        <div class="detail-date"><Clock3 :size="16" />{{ new Date(details.startedAt).toLocaleString('zh-CN') }}</div>
        <dl class="detail-stats"><div><dt>参考坐姿</dt><dd>{{ duration(details.goodSeconds) }}</dd></div><div><dt>偏离参考</dt><dd>{{ duration(details.badSeconds) }}</dd></div><div><dt>未知 / 校准</dt><dd>{{ duration(details.unknownSeconds) }}</dd></div><div><dt>离座 / 暂停</dt><dd>{{ duration(details.absentSeconds + details.pausedSeconds) }}</dd></div></dl>
        <h3 class="detail-heading">提醒记录</h3>
        <ul class="reminder-list"><li v-for="(event, index) in details.reminders" :key="index"><span>{{ shortTime(event.at) }}</span>{{ event.message }}</li><li v-if="!details.reminders.length" class="muted-text">这一段没有触发提醒。</li></ul>
      </template>
    </AppDialog>
  </div>
</template>
