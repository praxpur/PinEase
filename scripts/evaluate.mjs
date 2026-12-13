import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { scoreEvaluations } from './evaluation-score.mjs'

const formatPct = value => value === null ? '—' : (value * 100).toFixed(1) + '%'
const formatNumber = value => value === null ? '—' : value.toFixed(1)
const formatMs = value => value === null ? '—' : Math.round(value) + ' ms'
const show = value => String(value ?? '—').replace(/[|\r\n]/g, ' ')
const percentWithCount = (value, correct, total) => correct + '/' + total + ' (' + formatPct(value) + ')'

function markdown(report) {
  const lines = [
    '# PinEase 实机评测结果', '',
    '及时确认从动作开始加保持时长计算，允许提前 250 ms、延后 3 秒，且动作必须仍在持续。',
    '空白与中断标注不计分。覆盖率按有效结果计算，每帧最多覆盖 500 ms。', '',
    '## 分组结果', '',
    '| 版本 | 设备 | 端 · 模型 | 机位 · 光照 · 类型 | 人数 / 轮次 | 正常在座小时 | 误提醒 / 小时 | 覆盖率 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const g of report.groups) {
    lines.push('| ' + [g.revision, g.devices.join('、'), g.runtime + ' · ' + g.engine, g.position + ' · ' + g.light + ' · ' + g.mode,
      g.participants + ' / ' + g.rounds, formatNumber(g.normalMs / 3600000),
      g.falseReminders + ' / ' + formatNumber(g.falseRemindersPerHour), formatPct(g.coverage)].map(show).join(' | ') + ' |')
  }
  lines.push('', '## 各类及时识别率', '',
    '| 版本 · 设备 | 端 · 模型 | 机位 · 光照 · 类型 | 人工类别 | 类别正确 | 整体检出 | 对应提醒 |',
    '| --- | --- | --- | --- | --- | --- | --- |')
  for (const g of report.groups) {
    for (const [label, row] of Object.entries(g.classes)) {
      lines.push('| ' + [g.revision + ' · ' + g.devices.join('、'), g.runtime + ' · ' + g.engine, g.position + ' · ' + g.light + ' · ' + g.mode,
        label, percentWithCount(row.recall, row.timelyCorrect, row.trials), row.timelyDeviation + '/' + row.trials,
        row.timelyReminder + '/' + row.trials].map(show).join(' | ') + ' |')
    }
  }
  lines.push('', '## 单轮复核', '',
    '| 参与者 | 测试轮 | 有效标注 / 中断段 | 及时精确率 | 短动作误触发 | 提前 / 迟报 | 重复确认 / 提醒 | 未评分确认 / 提醒 | 实测 FPS | 推理 p50 / p95 | 结果年龄 p95 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const round of report.rounds) {
    const { metadata: m, metrics: r } = round
    lines.push('| ' + [m.participant, round.startedAt + (round.interrupted ? '（中断）' : ''),
      r.completedIntervals + ' / ' + r.incompleteIntervals, formatPct(r.timelyPrecision),
      percentWithCount(r.shortFalseTriggerRate, r.shortTriggered, r.shortTrials), r.early + ' / ' + r.late,
      r.repeatedConfirmations + ' / ' + r.repeatedReminders, r.unscoredConfirmations + ' / ' + r.unscoredReminders,
      formatNumber(r.fps), formatMs(r.inferenceP50Ms) + ' / ' + formatMs(r.inferenceP95Ms),
      formatMs(r.resultAgeP95Ms)].map(show).join(' | ') + ' |')
  }
  const yawnRounds = report.rounds.filter(round => round.metrics.yawn)
  if (yawnRounds.length) {
    lines.push('', '## 哈欠检测', '',
      '| 轮次 | 人脸模型 | 标注哈欠命中 | 说话／喝水误触发 | 其他检出 | 休息提醒 |',
      '| --- | --- | --- | --- | --- | --- |')
    for (const round of yawnRounds) {
      const y = round.metrics.yawn
      lines.push('| ' + [round.startedAt, y.available === true ? '可用' : y.available === false ? '不可用' : '未知',
        percentWithCount(y.recall, y.detected, y.trials),
        percentWithCount(y.controlFalseTriggerRate, y.triggeredControls, y.controlTrials),
        y.unscoredDetections, y.reminders].map(show).join(' | ') + ' |')
    }
  }
  lines.push('', '逐事件结果见 cases.csv。单轮混淆矩阵、各类延迟和离座／遮挡计数见 report.json。', '')
  return lines.join('\n')
}

function csv(columns, rows) {
  const cell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"'
  return '\uFEFF' + [columns, ...rows.map(row => columns.map(column => row[column]))]
    .map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

async function inputFiles(inputs) {
  const found = []
  for (const input of inputs) {
    const fullPath = path.resolve(input)
    if ((await stat(fullPath)).isDirectory()) {
      const entries = await readdir(fullPath, { withFileTypes: true })
      const names = entries.filter(entry => entry.isFile() && /^PinEase-eval-.*\.json$/i.test(entry.name))
        .map(entry => entry.name).sort()
      found.push(...names.map(name => path.join(fullPath, name)))
    } else found.push(fullPath)
  }
  return [...new Set(found)]
}

async function main(args) {
  if (!args.length || args.includes('--help')) {
    console.log('用法: pnpm evaluate <评测 JSON 或目录> [更多 JSON 或目录] [--out <输出目录>]')
    return
  }
  const inputs = []
  let outputDir = null
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--') continue
    if (args[index] === '--out') {
      if (!args[index + 1] || args[index + 1].startsWith('--') || outputDir) throw new Error('--out 需要指定一个输出目录。')
      outputDir = args[++index]
    } else if (args[index].startsWith('--')) throw new Error('无法识别的参数 ' + args[index])
    else inputs.push(args[index])
  }
  const files = await inputFiles(inputs)
  if (!files.length) throw new Error('未找到 PinEase 实机评测 JSON。')
  const runs = []
  const used = new Set()
  for (const file of files) {
    try {
      const run = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
      const id = JSON.stringify(run)
      if (used.has(id)) continue
      used.add(id)
      scoreEvaluations([run])
      runs.push(run)
    } catch (error) {
      throw new Error(file + ' — ' + error.message)
    }
  }
  const report = scoreEvaluations(runs)
  const summary = markdown(report)
  if (!outputDir) {
    console.log(summary)
    return
  }
  await mkdir(outputDir, { recursive: true })
  const tagged = (run, index, rows) => rows.map(row => ({ round: index + 1, participant: run.metadata.participant, ...row }))
  const allTruth = runs.flatMap((run, index) => tagged(run, index, run.truth))
  const allEvents = runs.flatMap((run, index) => tagged(run, index, run.events))
  const cases = report.rounds.flatMap((round, index) => tagged(round, index, round.outcomes))
  await Promise.all([
    writeFile(path.join(outputDir, 'report.md'), summary),
    writeFile(path.join(outputDir, 'report.json'), JSON.stringify(report, null, 2)),
    writeFile(path.join(outputDir, 'truth.csv'), csv(['round', 'participant', 'action', 'startMs', 'endMs', 'complete'], allTruth)),
    writeFile(path.join(outputDir, 'events.csv'), csv(['round', 'participant', 'atMs', 'kind', 'state', 'action', 'reason'], allEvents)),
    writeFile(path.join(outputDir, 'cases.csv'), csv(['round', 'participant', 'action', 'startMs', 'endMs', 'expectedAtMs', 'match', 'prediction',
      'confirmationDelayMs', 'reminderDelayMs', 'recoveryDelayMs', 'awayDelayMs', 'coverage', 'confirmations', 'reminders'], cases)),
  ])
  console.log('已分析 ' + runs.length + ' 轮评测，结果写入 ' + path.resolve(outputDir))
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
