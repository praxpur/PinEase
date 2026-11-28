import type { PostureState } from './types'

export const ACTION_LABELS = {
  normal: '正常在座',
  lower_head: '低头',
  raise_head: '抬头',
  head_tilt: '歪头',
  uneven_shoulders: '高低肩',
  slouch: '头肩下沉／含胸',
  neck_forward: '侧面头颈前偏',
  lean_side: '横向侧倾',
  closer: '靠近屏幕',
  face_support: '手托脸',
  short_motion: '短时动作',
  yawn: '打哈欠',
  yawn_control: '说话／喝水（哈欠对照）',
  occluded: '故意遮挡',
  away: '离座',
} as const

export type ActionLabel = keyof typeof ACTION_LABELS
export type ViewPosition = 'front' | 'left' | 'right'
export type EvaluationMode = 'scripted' | 'natural'

const postureReasons = new Map<string, ActionLabel>([
  ['头部有些低下', 'lower_head'],
  ['头部有些抬高', 'raise_head'],
  ['头部有些歪斜', 'head_tilt'],
  ['高低肩，身体有些侧倾', 'uneven_shoulders'],
  ['头肩下沉、可能有些含胸驼背', 'slouch'],
  ['头颈有些下沉', 'slouch'],
  ['头颈偏离参考位置', 'neck_forward'],
  ['身体有些侧倾', 'lean_side'],
  ['身体比参考位置更靠近屏幕', 'closer'],
  ['手托脸，试试放下手臂', 'face_support'],
])

export interface EvaluationSetup {
  participant: string
  device: string
  revision: string
  position: ViewPosition
  light: 'normal' | 'dark' | 'backlit'
  mode: EvaluationMode
  bypassCooldown: boolean
}

export interface EvaluationMetadata extends EvaluationSetup {
  runtime: 'web' | 'tauri'
  userAgent: string
  engine: string
  preferredModel: string
  resolution: [number, number]
  configuredFps: number
  sensitivity: number
  holdSeconds: number
  recoverySeconds: number
  cooldownSeconds: number
  lowLightBoost: boolean
  blinkEnabled: boolean
  yawnEnabled?: boolean
  yawnAvailable?: boolean
  headPoseEnabled: boolean
  featureVersion: number
  calibration: {
    sampleCount: number
    side: 'left' | 'right'
    pitch: boolean
    tilt: boolean
    neckHeight: boolean
  }
}

export interface TruthInterval {
  action: ActionLabel
  startMs: number
  endMs: number
  complete: boolean
}

export interface DetectedEvent {
  atMs: number
  kind: 'state' | 'confirmed' | 'reminder' | 'yawn' | 'yawn_reminder'
  state: PostureState
  action: ActionLabel | null
  reason: string
}

export interface FrameSample {
  atMs: number
  state: PostureState
  inferenceMs: number
  resultAgeMs: number
  light: 'normal' | 'dark' | 'backlit'
  valid: boolean
}

export interface EvaluationRun {
  schema: 1
  application: 'PinEase-evaluation'
  startedAt: string
  durationMs: number
  interrupted: boolean
  metadata: EvaluationMetadata
  truth: TruthInterval[]
  events: DetectedEvent[]
  frames: FrameSample[]
}

export class EvaluationRecorder {
  private open: Pick<TruthInterval, 'action' | 'startMs'> | null = null
  private previous: Pick<DetectedEvent, 'state' | 'action'> | null = null
  private run: EvaluationRun

  constructor(private start: number, metadata: EvaluationMetadata, startedAt = new Date().toISOString()) {
    this.run = {
      schema: 1, application: 'PinEase-evaluation', startedAt,
      durationMs: 0, interrupted: false, metadata, truth: [], events: [], frames: [],
    }
  }

  private offset(now: number) {
    return Math.max(0, Math.round(now - this.start))
  }

  startMark(action: ActionLabel, now: number) {
    if (this.open) return false
    this.open = { action, startMs: this.offset(now) }
    return true
  }

  endMark(now: number, complete = true) {
    if (!this.open) return false
    const endMs = this.offset(now)
    if (endMs > this.open.startMs) this.run.truth.push({ ...this.open, endMs, complete })
    this.open = null
    return true
  }

  recordState(state: PostureState, reason: string, now: number) {
    const recovering = state === 'bad' && reason === '正在回到参考坐姿'
    const action = state === 'bad' || state === 'candidate_bad'
      ? postureReasons.get(reason) ?? (recovering ? this.previous?.action ?? null : null)
      : null
    if (this.previous?.state === state && this.previous.action === action) return
    const kind = state === 'bad' && !recovering ? 'confirmed' : 'state'
    this.run.events.push({ atMs: this.offset(now), kind, state, action, reason })
    this.previous = { state, action }
  }

  recordReminder(reason: string, now: number) {
    this.run.events.push({
      atMs: this.offset(now), kind: 'reminder', state: 'bad',
      action: postureReasons.get(reason) ?? this.previous?.action ?? null, reason,
    })
  }

  recordYawn(kind: 'yawn' | 'yawn_reminder', state: PostureState, reason: string, now: number) {
    this.run.events.push({ atMs: this.offset(now), kind, state, action: 'yawn', reason })
  }

  recordFrame(capturedAt: number, receivedAt: number, sample: Omit<FrameSample, 'atMs' | 'resultAgeMs'>) {
    if (capturedAt < this.start) return
    this.run.frames.push({
      ...sample, atMs: this.offset(receivedAt), resultAgeMs: Math.max(0, Math.round(receivedAt - capturedAt)),
    })
  }

  finish(now: number, interrupted: boolean) {
    this.endMark(now, false)
    this.run.durationMs = this.offset(now)
    this.run.interrupted = interrupted
    return this.run
  }
}
