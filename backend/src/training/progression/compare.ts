import { THRESHOLDS, type Thresholds } from './config'
import type { Comparison, Performance } from './types'

const pct = (from: number, to: number) => (from === 0 ? 0 : ((to - from) / from) * 100)

/**
 * Compare two comparable performances.
 * - Same working load: judged on reps over the sets both sessions have (fair when set
 *   counts differ), so +1 rep is visible progress.
 * - Different loads: judged on the mean estimated-1RM score with an asymmetric noise
 *   band, so "more weight, fewer reps" is not misread as regression.
 */
export function comparePerformances(prev: Performance, curr: Performance, t: Thresholds = THRESHOLDS): Comparison {
  const sameLoad = prev.workingWeight === curr.workingWeight
  const common = Math.min(prev.workingSets.length, curr.workingSets.length)
  const sumReps = (p: Performance) => p.workingSets.slice(0, common).reduce((a, s) => a + s.reps, 0)
  const repsDelta = sumReps(curr) - sumReps(prev)
  const scoreChangePct = pct(prev.score, curr.score)

  let verdict: Comparison['verdict']
  if (sameLoad) {
    if (repsDelta > 0 || (repsDelta === 0 && curr.workingSets.length > prev.workingSets.length)) verdict = 'better'
    else if (repsDelta <= -t.worseRepsSameLoad) verdict = 'worse'
    else verdict = 'similar'
  } else if (scoreChangePct >= t.improvementPct) verdict = 'better'
  else if (scoreChangePct <= -t.worsePct) verdict = 'worse'
  else verdict = 'similar'

  return {
    verdict,
    sameLoad,
    loadChange: Math.round((curr.workingWeight - prev.workingWeight) * 100) / 100,
    repsDelta,
    scoreChangePct: Math.round(scoreChangePct * 10) / 10,
    volumeChangePct: Math.round(pct(prev.volume, curr.volume) * 10) / 10,
    setsDelta: curr.sets.length - prev.sets.length,
  }
}
