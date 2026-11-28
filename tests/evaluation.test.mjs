import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { scoreEvaluations } from '../scripts/evaluation-score.mjs'

const source = readFileSync(new URL('../src/domain/evaluation.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { EvaluationRecorder } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))

const metadata = {
  participant: 'P01', device: 'PC01', revision: 'baseline', runtime: 'web', engine: 'Full · GPU',
  position: 'front', light: 'normal', mode: 'scripted', bypassCooldown: true, holdSeconds: 6,
}
const stamp = '2026-11-25T00:00:00Z'
const mark = (action, startMs, endMs, complete = true) => ({ action, startMs, endMs, complete })
function score(truth, events, frames = [], changes = {}) {
  const run = {
    schema: 1, application: 'PinEase-evaluation', startedAt: stamp, durationMs: 80000,
    interrupted: false, metadata, truth, events, frames, ...changes,
  }
  return scoreEvaluations([run]).rounds[0]
}
const state = (atMs, value) => ({ atMs, kind: 'state', state: value })
const confirm = (atMs, action) => ({ atMs, kind: 'confirmed', state: 'bad', action })
const reminder = (atMs, action) => ({ atMs, kind: 'reminder', state: 'bad', action })
const frame = (atMs, value = 'normal', valid = true) => ({ atMs, state: value, valid, inferenceMs: 20, resultAgeMs: 30 })

test('the recorder uses one clock, keeps human labels independent, and records real reminders', () => {
  const recorder = new EvaluationRecorder(1000, metadata, stamp)
  recorder.recordState('normal', '', 1000)
  assert.equal(recorder.startMark('lower_head', 2000), true)
  assert.equal(recorder.startMark('raise_head', 2300), false)
  recorder.recordState('candidate_bad', '头部有些低下', 2100)
  recorder.recordState('bad', '头部有些低下', 8100)
  recorder.recordState('bad', '头部有些低下', 8200)
  recorder.recordReminder('头部有些低下', 8400)
  recorder.recordState('bad', '正在回到参考坐姿', 12500)
  recorder.recordState('normal', '', 14100)
  recorder.endMark(12000)
  recorder.recordFrame(990, 1050, { state: 'normal', valid: true, inferenceMs: 10, light: 'normal' })
  recorder.recordFrame(1500, 1525, { state: 'normal', valid: true, inferenceMs: 20, light: 'normal' })
  recorder.startMark('away', 15000)
  const run = recorder.finish(17000, true)
  assert.deepEqual(run.truth, [mark('lower_head', 1000, 11000), mark('away', 14000, 16000, false)])
  assert.deepEqual(run.events.map(row => row.kind), ['state', 'state', 'confirmed', 'reminder', 'state'])
  assert.equal(run.frames.length, 1)
  assert.equal(run.frames[0].resultAgeMs, 25)
  const result = scoreEvaluations([run]).rounds[0]
  assert.equal(result.outcomes[0].match, 'correct')
  assert.equal(result.outcomes[0].confirmationDelayMs, 6100)
  assert.equal(result.outcomes[0].reminderDelayMs, 6400)
  assert.equal(result.outcomes[0].recoveryDelayMs, 2100)
  assert.equal(result.metrics.incompleteIntervals, 1)
})

test('event scoring distinguishes wrong class, early, late, repeats, misses and unknown', () => {
  const truth = Array.from({ length: 5 }, (_, i) => mark('lower_head', i * 12000, i * 12000 + 11000))
  const events = [
    confirm(6100, 'raise_head'), confirm(6700, 'lower_head'),
    confirm(17000, 'lower_head'),
    confirm(33500, 'lower_head'),
    state(36001, 'unknown'),
    state(48500, 'candidate_bad'),
  ]
  const result = score(truth, events, [frame(49000, 'candidate_bad')])
  assert.deepEqual(result.outcomes.map(row => row.match), ['wrong_class', 'early', 'late', 'missed_unavailable', 'missed_candidate'])
  assert.equal(result.metrics.timelyByClass.lower_head.timelyDeviation, 1)
  assert.equal(result.metrics.timelyByClass.lower_head.trials, 5)
  assert.equal(result.metrics.repeatedConfirmations, 1)
  assert.equal(result.metrics.timelyPrecision, 0)
  assert.equal(result.metrics.confusion.lower_head.raise_head, 1)
})

test('normal time includes stalls and short actions; deliberately occluded and away time are separate', () => {
  const truth = [mark('normal', 0, 5000), mark('short_motion', 5000, 7000), mark('occluded', 9000, 11000), mark('away', 12000, 20000)]
  const events = [confirm(500, 'head_tilt'), reminder(1300, 'head_tilt'), confirm(5400, 'lower_head'),
    reminder(7000, 'lower_head'), state(10000, 'absent'), state(11000, 'normal'), state(17000, 'absent')]
  const m = score(truth, events, [frame(0), frame(200), frame(400, 'unknown'), frame(5000)]).metrics
  assert.equal(m.normalMs, 7000)
  assert.equal(m.availableMs, 7000)
  assert.equal(m.coveredMs, 900)
  assert.equal(m.falseReminders, 1)
  assert.equal(m.unscoredReminders, 1)
  assert.equal(m.shortFalseTriggerRate, 1)
  assert.equal(m.falseAway, 1)
  assert.equal(m.awayDelayP95Ms, 5000)
})

test('empty samples, truncated labels and overlapping intervals do not create successful results', () => {
  const result = score([mark('lower_head', 0, 2500), mark('raise_head', 4000, 15000, false)], [confirm(1000, 'lower_head')])
  assert.deepEqual(result.metrics.timelyByClass, {})
  assert.equal(result.metrics.timelyPrecision, null)
  assert.equal(result.metrics.unscoredConfirmations, 1)
  assert.equal(result.metrics.inferenceP95Ms, null)
  assert.equal(result.metrics.coverage, 0)
  assert.throws(() => score([mark('normal', 0, 5000), mark('normal', 4999, 6000)], []), /重叠/)
})

test('multiple rounds group by actual engine, device and test settings', () => {
  const run = {
    application: 'PinEase-evaluation', schema: 1, startedAt: stamp, metadata,
    durationMs: 10000, interrupted: false, truth: [mark('lower_head', 0, 10000)],
    frames: [], events: [confirm(6200, 'lower_head')],
  }
  const groups = scoreEvaluations([
    run, { ...run, metadata: { ...metadata, participant: 'P02' }, events: [] },
    { ...run, metadata: { ...metadata, device: 'PC02' } },
    { ...run, metadata: { ...metadata, engine: 'Lite · CPU' } },
  ]).groups
  assert.equal(groups.length, 3)
  assert.equal(groups[0].participants, 2)
  assert.equal(groups[0].classes.lower_head.recall, .5)
})

test('yawn events use closure timing and controls without entering posture accuracy', () => {
  const result = score(
    [mark('yawn', 1000, 3400), mark('yawn_control', 5000, 7000), mark('normal', 8000, 11000)],
    [
      { atMs: 3650, kind: 'yawn', action: 'yawn', state: 'normal' },
      { atMs: 6000, kind: 'yawn', action: 'yawn', state: 'normal' },
      { atMs: 6001, kind: 'yawn_reminder', action: 'yawn', state: 'normal' },
    ], [], { metadata: { ...metadata, yawnEnabled: true, yawnAvailable: true } },
  )
  assert.equal(result.metrics.yawn.recall, 1)
  assert.equal(result.metrics.yawn.controlFalseTriggerRate, 1)
  assert.equal(result.metrics.yawn.reminders, 1)
  assert.deepEqual(result.outcomes.map(row => row.match), ['yawn_detected', 'yawn_false_positive', 'clear'])
  assert.deepEqual(result.metrics.timelyByClass, {})
  assert.equal(result.metrics.falseReminders, 0)
})
