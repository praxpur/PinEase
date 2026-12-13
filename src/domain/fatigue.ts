const EYE_WINDOW_MS = 60_000
const MOUTH_WINDOW_MS = 300_000
const LONG_CLOSURE_MS = 600

interface Interval {
  start: number
  end: number
}

export interface FatigueEstimate {
  score: number | null
  level: 'waiting' | 'insufficient' | 'low' | 'moderate' | 'high'
  closedShare: number | null
  longClosures: number | null
  yawns: number | null
  eyeSeconds: number
  mouthSeconds: number
}

function observedTime(intervals: Interval[], cutoff: number): number {
  while (intervals.length && intervals[0]!.end <= cutoff) intervals.shift()
  return intervals.reduce((total, interval) => total + interval.end - Math.max(interval.start, cutoff), 0)
}

function addObservation(intervals: Interval[], start: number, end: number) {
  const last = intervals.at(-1)
  if (last?.end === start) last.end = end
  else intervals.push({ start, end })
}

const validScore = (value: number | null): value is number =>
  value !== null && Number.isFinite(value) && value >= 0 && value <= 1
const fraction = (value: number) => Math.max(0, Math.min(1, value))

/** Experimental cue index for desk use. The inputs describe observed behavior. */
export class FatigueTracker {
  private firstFrame: number | null = null
  private lastEye: number | null = null
  private lastMouth: number | null = null
  private eyeCoverage: Interval[] = []
  private mouthCoverage: Interval[] = []
  private longClosures: Interval[] = []
  private closedAt: number | null = null
  private witnessedOpen = false

  reset() {
    this.firstFrame = this.lastEye = this.lastMouth = this.closedAt = null
    this.witnessedOpen = false
    this.eyeCoverage = []
    this.mouthCoverage = []
    this.longClosures = []
  }

  update(eyeClosure: number | null, mouthVisible: boolean, now: number) {
    if (!Number.isFinite(now)) return
    this.firstFrame ??= now
    if (mouthVisible && this.lastMouth !== null && now > this.lastMouth && now - this.lastMouth <= 450) {
      addObservation(this.mouthCoverage, this.lastMouth, now)
    }
    this.lastMouth = mouthVisible ? now : null

    if (!validScore(eyeClosure) || this.lastEye === null || now <= this.lastEye || now - this.lastEye > 200) {
      this.closedAt = null
      this.witnessedOpen = false
    } else {
      addObservation(this.eyeCoverage, this.lastEye, now)
    }
    if (!validScore(eyeClosure)) {
      this.lastEye = null
      return
    }
    if (eyeClosure <= .4) {
      if (this.closedAt !== null && now - this.closedAt >= LONG_CLOSURE_MS) {
        this.longClosures.push({ start: this.closedAt, end: now })
      }
      this.closedAt = null
      this.witnessedOpen = true
    } else if (eyeClosure >= .75 && this.witnessedOpen) {
      this.closedAt = now
      this.witnessedOpen = false
    }
    this.lastEye = now
  }

  snapshot(now: number, yawnCount: number): FatigueEstimate {
    const elapsed = Math.max(0, now - (this.firstFrame ?? now))
    const eyeMs = observedTime(this.eyeCoverage, now - EYE_WINDOW_MS)
    const mouthMs = observedTime(this.mouthCoverage, now - MOUTH_WINDOW_MS)
    const totals = { eyeSeconds: Math.floor(eyeMs / 1000), mouthSeconds: Math.floor(mouthMs / 1000) }
    const eyeReady = this.lastEye !== null && now - this.lastEye <= 500
      && eyeMs >= Math.max(30_000, Math.min(elapsed, EYE_WINDOW_MS) * .6)
    const mouthReady = this.lastMouth !== null && now - this.lastMouth <= 500
      && mouthMs >= Math.max(60_000, Math.min(elapsed, MOUTH_WINDOW_MS) * .6)
    const closedMs = observedTime(this.longClosures, now - EYE_WINDOW_MS)
    const closedShare = eyeReady ? fraction(closedMs / eyeMs) : null
    const longClosures = eyeReady ? this.longClosures.length : null
    const yawns = mouthReady ? yawnCount : null
    if (closedShare === null || longClosures === null || yawns === null) {
      const level = elapsed < 60_000 && this.lastEye !== null && this.lastMouth !== null ? 'waiting' : 'insufficient'
      return { score: null, level, closedShare, longClosures, yawns, ...totals }
    }
    // One kind of evidence alone cannot reach the highest label.
    const eyePoints = 40 * fraction(closedShare / .06) + 15 * fraction(longClosures / 3)
    const mouthPoints = 45 * fraction(yawns / 3)
    const score = Math.round(eyePoints + mouthPoints)
    const level = score >= 60 ? 'high' : score >= 30 ? 'moderate' : 'low'
    return { score, level, closedShare, longClosures, yawns, ...totals }
  }
}
