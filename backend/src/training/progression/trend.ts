import { daysBetween } from '../dates'
import { THRESHOLDS, type Thresholds } from './config'
import type { Performance, TrendResult } from './types'

function median3(a: number, b: number, c: number): number {
  return [a, b, c].sort((x, y) => x - y)[1]
}

/** Rolling median of 3: one unusually strong or weak day can't create or hide a trend. */
export function smooth(scores: number[]): number[] {
  return scores.map((s, i) => (i < 2 ? s : median3(scores[i - 2], scores[i - 1], s)))
}

/** Sessions with too few completed sets are excluded (they skew the per-set average). */
export function trendEligible(history: Performance[], t: Thresholds = THRESHOLDS): Performance[] {
  return history.filter(p => {
    const planned = p.plannedSets ?? p.sets.length
    return p.sets.length >= Math.max(1, Math.ceil(planned * t.minCompletionForTrend))
  })
}

/**
 * Classify the trend of comparable performances (ascending by date).
 * See THRESHOLDS for the meaning of each cut-off.
 */
export function detectTrend(historyAsc: Performance[], t: Thresholds = THRESHOLDS): TrendResult {
  const h = trendEligible(historyAsc, t)
  const n = h.length
  if (n < t.minSessionsForTrend) {
    return { status: 'insufficient_data', sessionsConsidered: n, sessionsSinceImprovement: 0, daysSinceImprovement: 0, changePct: null }
  }

  const raw = h.map(p => p.score)
  const s = smooth(raw)

  // Index of the last session that set a meaningfully higher smoothed best.
  let best = s[0]
  let bestIdx = 0
  let peak = s[0]
  for (let i = 1; i < n; i++) {
    if (s[i] > best * (1 + t.improvementPct / 100)) {
      best = s[i]
      bestIdx = i
    }
    peak = Math.max(peak, s[i])
  }
  const sessionsSinceImprovement = n - 1 - bestIdx
  const daysSinceImprovement = daysBetween(h[bestIdx].date, h[n - 1].date)
  const changePct = Math.round(((s[n - 1] - s[0]) / s[0]) * 1000) / 10

  const base = { sessionsConsidered: n, sessionsSinceImprovement, daysSinceImprovement, changePct }

  // Declining: the last `declineSessions` raw scores AND the smoothed latest are all
  // meaningfully below the peak. Requires one more session than the decline run itself.
  const floor = peak * (1 - t.declinePct / 100)
  const recent = raw.slice(-t.declineSessions)
  if (n > t.declineSessions && recent.every(r => r < floor) && s[n - 1] < floor) {
    return { status: 'declining', ...base }
  }
  if (sessionsSinceImprovement >= t.persistentPlateauSessions && daysSinceImprovement >= t.persistentPlateauDays) {
    return { status: 'persistent_plateau', ...base }
  }
  if (sessionsSinceImprovement >= t.possiblePlateauSessions && daysSinceImprovement >= t.possiblePlateauDays) {
    return { status: 'possible_plateau', ...base }
  }
  if (sessionsSinceImprovement <= 1 && bestIdx > 0) return { status: 'progressing', ...base }
  return { status: 'stable', ...base }
}
