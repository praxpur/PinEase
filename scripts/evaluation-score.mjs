const NORMAL = new Set(['normal', 'short_motion'])
const UNAVAILABLE = new Set(['away', 'occluded'])
const VALID_STATES = new Set(['normal', 'candidate_bad', 'bad'])
const MAX_FRAME_COVERAGE_MS = 500
const EARLY_TOLERANCE_MS = 250
const LATE_TOLERANCE_MS = 3000
const ratio = (numerator, denominator) => denominator > 0 ? numerator / denominator : null

function quantile(values, fraction) {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.ceil(sorted.length * fraction) - 1]
}

function validateRun(run) {
  if (run?.application !== 'PinEase-evaluation' || run.schema !== 1
    || !Array.isArray(run.truth) || !Array.isArray(run.events) || !Array.isArray(run.frames)
    || !Number.isFinite(run.durationMs) || run.durationMs < 0
    || !Number.isFinite(run.metadata?.holdSeconds) || run.metadata.holdSeconds <= 0) {
    throw new Error('需要实机评测面板导出的 PinEase-evaluation JSON。')
  }
  let previousEndMs = 0
  for (const mark of run.truth) {
    if (!Number.isFinite(mark.startMs) || !Number.isFinite(mark.endMs) || mark.startMs < previousEndMs
      || mark.endMs <= mark.startMs || mark.endMs > run.durationMs
      || typeof mark.action !== 'string' || typeof mark.complete !== 'boolean') {
      throw new Error('标注时间区间无效、重叠或超出本轮。')
    }
    previousEndMs = mark.endMs
  }
  for (const rows of [run.events, run.frames]) {
    let previousAtMs = 0
    for (const row of rows) {
      if (!Number.isFinite(row.atMs) || row.atMs < previousAtMs || row.atMs > run.durationMs) {
        throw new Error('记录时间顺序无效或超出本轮。')
      }
      previousAtMs = row.atMs
    }
  }
}

function scoreYawns(run, truth) {
  const detections = run.events.filter(event => event.kind === 'yawn')
  const matched = new Set()
  const cases = new Map()
  const positives = truth.filter(mark => mark.action === 'yawn')
  const controls = truth.filter(mark => mark.action === 'yawn_control')
  for (const mark of positives) {
    // Detection happens on mouth closure, close to the observer's end mark.
    const nextMark = truth.find(next => next.startMs >= mark.endMs)
    const end = Math.min(mark.endMs + 750, nextMark ? nextMark.startMs - 1 : Infinity)
    const detection = detections.find(event => !matched.has(event) && event.atMs >= mark.startMs && event.atMs <= end)
    if (detection) matched.add(detection)
    cases.set(mark, { match: detection ? 'yawn_detected' : 'yawn_missed', detection })
  }
  const detected = matched.size
  let falsePositives = 0
  let triggeredControls = 0
  for (const mark of controls) {
    const falseEvents = detections.filter(event => !matched.has(event) && event.atMs >= mark.startMs && event.atMs < mark.endMs)
    for (const event of falseEvents) matched.add(event)
    falsePositives += falseEvents.length
    if (falseEvents.length) triggeredControls++
    cases.set(mark, { match: falseEvents.length ? 'yawn_false_positive' : 'yawn_clear', detection: falseEvents[0] })
  }
  return {
    cases,
    metrics: {
      available: run.metadata.yawnAvailable ?? null,
      trials: positives.length, detected, recall: ratio(detected, positives.length),
      controlTrials: controls.length, triggeredControls, controlFalseTriggerRate: ratio(triggeredControls, controls.length),
      falsePositives, unscoredDetections: detections.length - matched.size,
      reminders: run.events.filter(event => event.kind === 'yawn_reminder').length,
    },
  }
}

function summarizeRun(run) {
  validateRun(run)
  const { holdSeconds } = run.metadata
  const holdMs = holdSeconds * 1000
  const truth = run.truth.filter(mark => mark.complete)
  const yawn = run.metadata.yawnEnabled ? scoreYawns(run, truth) : null
  const outcomes = []
  const confusion = {}
  const classes = {}
  let coveredMs = 0
  let availableMs = 0
  let normalMs = 0
  let falseReminders = 0
  let falseConfirmations = 0
  let repeatedConfirmations = 0
  let repeatedReminders = 0
  let scoredConfirmations = 0
  let correctlyMatchedConfirmations = 0
  let scoredReminders = 0
  let shortTrials = 0
  let shortTriggered = 0
  let early = 0
  let late = 0
  let awayCount = 0
  let awayDetected = 0
  let occludedCount = 0
  let falseAway = 0
  let postureRemindersUnavailable = 0
  const confirmationDelays = []
  const reminderDelays = []
  const recoveryDelays = []
  const awayDelays = []
  let frameIndex = 0
  let eventIndex = 0
  let stateBefore = null

  for (let index = 0; index < truth.length; index++) {
    const mark = truth[index]
    const { action, startMs, endMs } = mark
    const duration = endMs - startMs
    const expectedAtMs = startMs + holdMs
    const intervalEvents = []
    while (eventIndex < run.events.length && run.events[eventIndex].atMs < startMs) {
      const event = run.events[eventIndex++]
      if (event.kind === 'state' || event.kind === 'confirmed') stateBefore = event.state
    }
    const initialState = stateBefore
    while (eventIndex < run.events.length && run.events[eventIndex].atMs < endMs) {
      const event = run.events[eventIndex++]
      if (event.kind === 'state' || event.kind === 'confirmed' || event.kind === 'reminder') intervalEvents.push(event)
      if (event.kind === 'state' || event.kind === 'confirmed') stateBefore = event.state
    }

    let intervalCoveredMs = 0
    while (frameIndex + 1 < run.frames.length && run.frames[frameIndex + 1].atMs <= startMs) frameIndex++
    for (let i = frameIndex; i < run.frames.length && run.frames[i].atMs < endMs; i++) {
      const frame = run.frames[i]
      const coveredFrom = Math.max(startMs, frame.atMs)
      const coveredUntil = Math.min(endMs, run.frames[i + 1]?.atMs ?? Infinity, frame.atMs + MAX_FRAME_COVERAGE_MS)
      if (frame.valid && VALID_STATES.has(frame.state)) intervalCoveredMs += Math.max(0, coveredUntil - coveredFrom)
    }
    if (!UNAVAILABLE.has(action)) {
      coveredMs += intervalCoveredMs
      availableMs += duration
    }

    const confirmations = intervalEvents.filter(event => event.kind === 'confirmed')
    const reminders = intervalEvents.filter(event => event.kind === 'reminder')
    scoredConfirmations += confirmations.length
    scoredReminders += reminders.length
    const result = {
      ...mark, expectedAtMs: null, match: '', prediction: null, confirmationDelayMs: null,
      reminderDelayMs: null, recoveryDelayMs: null, awayDelayMs: null, coverage: ratio(intervalCoveredMs, duration),
      confirmations: confirmations.length, reminders: reminders.length,
    }
    outcomes.push(result)

    if (action === 'yawn' || action === 'yawn_control') {
      const outcome = yawn?.cases.get(mark)
      result.match = outcome?.match ?? 'yawn_disabled'
      result.prediction = outcome?.detection ? 'yawn' : null
      result.confirmationDelayMs = outcome?.detection ? outcome.detection.atMs - startMs : null
      scoredConfirmations -= confirmations.length
      scoredReminders -= reminders.length
      continue
    }
    if (NORMAL.has(action)) {
      if (action === 'normal') normalMs += duration
      else {
        shortTrials++
        if (confirmations.length) shortTriggered++
      }
      falseConfirmations += confirmations.length
      // Short actions are expected normal behavior but get their own rate.
      // Include their time in the false-reminder denominator when counting their reminders.
      if (action === 'short_motion') normalMs += duration
      falseReminders += reminders.length
      result.match = confirmations.length || reminders.length ? 'false_positive' : 'clear'
      continue
    }
    if (UNAVAILABLE.has(action)) {
      const firstAway = intervalEvents.find(event => event.kind !== 'reminder' && event.state === 'absent')
      postureRemindersUnavailable += reminders.length
      result.coverage = null
      if (action === 'away') {
        awayCount++
        result.match = firstAway ? 'away_detected' : initialState === 'absent' ? 'already_away' : 'away_missed'
        if (firstAway) {
          awayDetected++
          result.awayDelayMs = firstAway.atMs - startMs
          awayDelays.push(result.awayDelayMs)
        }
      } else {
        occludedCount++
        result.match = firstAway || initialState === 'absent' ? 'false_away' : 'occluded'
        if (result.match === 'false_away') falseAway++
      }
      continue
    }
    if (duration < holdMs) {
      result.match = 'positive_too_short'
      scoredConfirmations -= confirmations.length
      scoredReminders -= reminders.length
      continue
    }

    const withinWindow = event => event.atMs >= expectedAtMs - EARLY_TOLERANCE_MS && event.atMs <= expectedAtMs + LATE_TOLERANCE_MS
    const confirmation = confirmations.find(withinWindow) ?? confirmations[0]
    const reminder = reminders.find(withinWindow) ?? reminders[0]
    const timely = !!confirmation && withinWindow(confirmation)
    const correct = timely && confirmation.action === action
    const rightReminder = !!reminder && withinWindow(reminder) && reminder.action === action
    const label = confirmation ? confirmation.action ?? 'unclassified' : 'no_confirmation'
    const counts = classes[action] ??= { trials: 0, timelyCorrect: 0, timelyDeviation: 0, timelyReminder: 0 }
    counts.trials++
    if (timely) counts.timelyDeviation++
    if (correct) counts.timelyCorrect++
    if (rightReminder) counts.timelyReminder++
    correctlyMatchedConfirmations += Number(correct)
    const row = confusion[action] ??= {}
    row[label] = (row[label] ?? 0) + 1

    repeatedConfirmations += Math.max(0, confirmations.length - 1)
    repeatedReminders += Math.max(0, reminders.length - 1)
    result.expectedAtMs = expectedAtMs
    result.prediction = label
    if (confirmation) {
      result.confirmationDelayMs = confirmation.atMs - startMs
      if (correct) confirmationDelays.push(result.confirmationDelayMs)
    }
    if (reminder) {
      result.reminderDelayMs = reminder.atMs - startMs
      if (rightReminder) reminderDelays.push(result.reminderDelayMs)
    }
    // Recoveries count only an actual return to normal after the action ends.
    if (confirmation && stateBefore !== 'normal') {
      const nextDisturbance = truth.slice(index + 1).find(next => next.action !== 'normal')
      const untilMs = Math.min(run.durationMs, endMs + 10000, nextDisturbance?.startMs ?? Infinity)
      for (let i = eventIndex; i < run.events.length && run.events[i].atMs < untilMs; i++) {
        const event = run.events[i]
        if (event.kind === 'state' && event.state === 'normal') {
          result.recoveryDelayMs = event.atMs - endMs
          recoveryDelays.push(result.recoveryDelayMs)
          break
        }
      }
    }
    if (correct) result.match = 'correct'
    else if (timely) result.match = 'wrong_class'
    else if (confirmation) {
      result.match = confirmation.atMs < expectedAtMs - EARLY_TOLERANCE_MS ? 'early' : 'late'
      if (result.match === 'early') early++
      else late++
    } else if (intervalCoveredMs === 0) result.match = 'missed_unavailable'
    else if (intervalEvents.some(event => event.state === 'candidate_bad') || initialState === 'candidate_bad') result.match = 'missed_candidate'
    else result.match = 'missed'
  }

  return {
    metadata: run.metadata, startedAt: run.startedAt, durationMs: run.durationMs, interrupted: run.interrupted, outcomes,
    metrics: {
      ...(yawn ? { yawn: yawn.metrics } : {}),
      timelyByClass: Object.fromEntries(Object.entries(classes).map(([label, counts]) => [label, {
        ...counts, recall: ratio(counts.timelyCorrect, counts.trials), missedOrIncorrect: counts.trials - counts.timelyCorrect,
      }])),
      confusion, falseReminders, falseConfirmations, normalMs,
      falseRemindersPerHour: ratio(falseReminders * 3600000, normalMs),
      falseConfirmationsPerHour: ratio(falseConfirmations * 3600000, normalMs),
      shortTrials, shortTriggered, shortFalseTriggerRate: ratio(shortTriggered, shortTrials),
      repeatedConfirmations, repeatedReminders, early, late, scoredConfirmations, correctlyMatchedConfirmations,
      unscoredConfirmations: run.events.filter(event => event.kind === 'confirmed').length - scoredConfirmations,
      unscoredReminders: run.events.filter(event => event.kind === 'reminder').length - scoredReminders,
      timelyPrecision: ratio(correctlyMatchedConfirmations, scoredConfirmations),
      coverage: ratio(coveredMs, availableMs), coveredMs, availableMs,
      completedIntervals: truth.length, incompleteIntervals: run.truth.length - truth.length,
      labelledMs: truth.reduce((sum, mark) => sum + mark.endMs - mark.startMs, 0),
      confirmationDelayP50Ms: quantile(confirmationDelays, .50), confirmationDelayP95Ms: quantile(confirmationDelays, .95),
      reminderDelayP50Ms: quantile(reminderDelays, .50), reminderDelayP95Ms: quantile(reminderDelays, .95),
      recoveryDelayP50Ms: quantile(recoveryDelays, .50), recoveryDelayP95Ms: quantile(recoveryDelays, .95),
      awayCount, awayDetected, awayDelayP95Ms: quantile(awayDelays, .95),
      occludedCount, falseAway, postureRemindersUnavailable,
      frames: run.frames.length, fps: ratio(run.frames.length * 1000, run.durationMs),
      frameGapP95Ms: quantile(run.frames.slice(1).map((frame, index) => frame.atMs - run.frames[index].atMs), .95),
      inferenceP50Ms: quantile(run.frames.map(frame => frame.inferenceMs).filter(Number.isFinite), .50),
      inferenceP95Ms: quantile(run.frames.map(frame => frame.inferenceMs).filter(Number.isFinite), .95),
      resultAgeP95Ms: quantile(run.frames.map(frame => frame.resultAgeMs).filter(Number.isFinite), .95),
    },
  }
}

export function scoreEvaluations(runs) {
  const rounds = runs.map(summarizeRun)
  const groups = new Map()
  for (const round of rounds) {
    const { metadata: m, metrics } = round
    const key = {
      revision: m.revision, device: m.device, runtime: m.runtime, engine: m.engine, position: m.position,
      light: m.light, mode: m.mode, bypassCooldown: m.bypassCooldown, sensitivity: m.sensitivity,
      holdSeconds: m.holdSeconds, recoverySeconds: m.recoverySeconds, cooldownSeconds: m.cooldownSeconds,
      configuredFps: m.configuredFps, lowLightBoost: m.lowLightBoost,
      blinkEnabled: m.blinkEnabled, headPoseEnabled: m.headPoseEnabled,
      ...(m.yawnEnabled ? { yawnEnabled: true, yawnAvailable: m.yawnAvailable } : {}),
    }
    const id = JSON.stringify(key)
    if (!groups.has(id)) groups.set(id, {
      ...key, rounds: 0, participants: new Set(), devices: new Set(), classes: {},
      normalMs: 0, falseReminders: 0, coveredMs: 0, availableMs: 0, incompleteRounds: 0,
    })
    const group = groups.get(id)
    group.rounds++
    group.participants.add(m.participant)
    group.devices.add(m.device)
    if (round.interrupted || metrics.incompleteIntervals > 0) group.incompleteRounds++
    group.normalMs += metrics.normalMs
    group.falseReminders += metrics.falseReminders
    group.coveredMs += metrics.coveredMs
    group.availableMs += metrics.availableMs
    for (const [label, counts] of Object.entries(metrics.timelyByClass)) {
      const total = group.classes[label] ??= { trials: 0, timelyCorrect: 0, timelyDeviation: 0, timelyReminder: 0 }
      total.trials += counts.trials
      total.timelyCorrect += counts.timelyCorrect
      total.timelyDeviation += counts.timelyDeviation
      total.timelyReminder += counts.timelyReminder
    }
  }
  return {
    rounds,
    groups: [...groups.values()].map(group => ({
      ...group, participants: group.participants.size, devices: [...group.devices],
      coverage: ratio(group.coveredMs, group.availableMs),
      falseRemindersPerHour: ratio(group.falseReminders * 3600000, group.normalMs),
      classes: Object.fromEntries(Object.entries(group.classes).map(([label, counts]) => [label, {
        ...counts, recall: ratio(counts.timelyCorrect, counts.trials),
      }])),
    })),
  }
}
