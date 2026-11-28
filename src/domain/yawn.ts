export const YAWN_WINDOW_MS = 5 * 60 * 1000
export const YAWN_REMINDER_COUNT = 3

export interface YawnSignal {
  jawOpen: number
  lipRatio: number
}

/** Both the facial expression score and the shape of the lips must be usable. */
export function readYawnSignal(
  points: { x: number; y: number }[] | undefined,
  categories: { categoryName: string; score: number }[],
  width: number,
  height: number,
): YawnSignal | null {
  const jawOpen = categories.find(item => item.categoryName === 'jawOpen')?.score
  if (jawOpen === undefined || !Number.isFinite(jawOpen) || jawOpen < 0 || jawOpen > 1
    || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
  const lips = [points?.[61], points?.[291], points?.[13], points?.[14]]
  if (!lips.every(point => point && point.x > 0 && point.x < 1 && point.y > 0 && point.y < 1)) return null
  const [left, right, upper, lower] = lips
  const mouthWidth = Math.hypot((right!.x - left!.x) * width, (right!.y - left!.y) * height)
  if (mouthWidth < Math.max(8, width * .025)) return null
  const lipGap = Math.hypot((lower!.x - upper!.x) * width, (lower!.y - upper!.y) * height)
  return { jawOpen, lipRatio: lipGap / mouthWidth }
}

/** Counts a complete closed–wide-open–closed cycle from continuous observations. */
export class YawnTracker {
  private previous: number | null = null
  private armed = false
  private openedAt: number | null = null
  private lastWideAt: number | null = null
  private events: number[] = []

  private breakCycle() {
    this.previous = this.openedAt = this.lastWideAt = null
    this.armed = false
  }

  reset() {
    this.breakCycle()
    this.events = []
  }

  recentCount(now: number): number {
    this.events = this.events.filter(time => now - time < YAWN_WINDOW_MS)
    return this.events.length
  }

  update(signal: YawnSignal | null, now: number): boolean {
    if (!signal || !Number.isFinite(now)
      || !Number.isFinite(signal.jawOpen) || signal.jawOpen < 0 || signal.jawOpen > 1
      || !Number.isFinite(signal.lipRatio) || signal.lipRatio < 0) {
      this.breakCycle()
      return false
    }
    if (this.previous !== null && (now <= this.previous || now - this.previous > 450)) this.breakCycle()
    this.previous = now
    const wide = signal.jawOpen >= .55 && signal.lipRatio >= .28
    const closed = signal.jawOpen <= .28 && signal.lipRatio <= .18
    if (closed) {
      const completed = this.openedAt !== null && this.lastWideAt !== null
        && this.lastWideAt - this.openedAt >= 900 && now - this.openedAt <= 6500
        && now - this.lastWideAt <= 450
      this.openedAt = this.lastWideAt = null
      this.armed = true
      if (completed) {
        this.recentCount(now)
        this.events.push(now)
      }
      return completed
    }
    // Short intermediate readings permit a natural closing motion and reject
    // repeated opening/closing during speech from joining into one event.
    if (this.lastWideAt !== null && now - this.lastWideAt > 450) {
      this.openedAt = this.lastWideAt = null
      this.armed = false
    }
    if (wide && (this.armed || this.openedAt !== null)) {
      this.openedAt ??= now
      this.lastWideAt = now
      this.armed = false
    }
    return false
  }
}
