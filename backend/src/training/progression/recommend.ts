import { roundToIncrement, type Unit } from '../units'
import { comparePerformances } from './compare'
import { THRESHOLDS, type Thresholds } from './config'
import { effectiveLoad } from './normalize'
import { detectTrend } from './trend'
import { applyDayMode, stepFor } from './daymode'
import type {
  Action, DayMode, Decision, Performance, ProgressionConfig, Reason, RecoveryContext, ReviewTopic, Target,
} from './types'

export interface RecommendInput {
  /** Comparable history (same exercise + equipment), ascending by date. Last = most recent. */
  history: Performance[]
  target: Target
  config: ProgressionConfig
  isBodyweight: boolean
  unit: Unit
  /** Most recent recovery check-in, if any. Context only — never changes the load. */
  recovery?: RecoveryContext | null
  /** Today's mode (from the readiness check-in or a manual pick). Default: normal. */
  dayMode?: DayMode
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Add one step (1 rep, or ~5% for timed holds) to the two weakest sets, never above the ceiling. */
export function nextRepTargets(reps: number[], sets: number, repMin: number, repMax: number, step = 1): number[] {
  const base = Array.from({ length: sets }, (_, i) => Math.min(repMax, Math.max(repMin, reps[i] ?? repMin)))
  const order = base.map((r, i) => [r, i] as const).sort((a, b) => a[0] - b[0] || b[1] - a[1])
  let bumped = 0
  for (const [r, i] of order) {
    if (bumped >= 2) break
    if (r < repMax) {
      base[i] = Math.min(repMax, r + step)
      bumped++
    }
  }
  return base
}

function increaseLoad(
  current: number, steps: number, input: RecommendInput, t: Thresholds, reasons: Reason[],
): number {
  const { increment, maxIncreasePct } = input.config
  const effective = effectiveLoad(current, input.isBodyweight, input.unit, t)
  const capDelta = (effective * maxIncreasePct) / 100
  let delta = increment * steps
  if (delta > capDelta) {
    // Cap to the % limit, but always allow one increment (the smallest achievable jump).
    delta = Math.max(increment, Math.floor(capDelta / increment) * increment)
    if (steps > 1) reasons.push({ code: 'capped_increase', maxIncreasePct })
  }
  return roundToIncrement(current + delta, increment)
}

function reduceLoad(current: number, input: RecommendInput, t: Thresholds): number {
  const { increment } = input.config
  const reduced = roundToIncrement(current * (1 - t.reduceLoadFraction), increment)
  return Math.max(0, Math.min(reduced, current - increment))
}

function reviewFor(status: Decision['trend']['status']): ReviewTopic[] {
  switch (status) {
    case 'possible_plateau':
      return ['execution', 'rest', 'sleep', 'recovery', 'food']
    case 'persistent_plateau':
      return ['execution', 'sleep', 'recovery', 'food', 'programming']
    case 'declining':
      return ['fatigue', 'sleep', 'recovery', 'food']
    default:
      return []
  }
}

/**
 * Deterministic double-progression recommendation for the next session.
 * Order of precedence: no history → pain → technique → manual policy → incomplete
 * session → below range → top of range → within range; then trend overlays.
 */
export function recommend(input: RecommendInput, t: Thresholds = THRESHOLDS): Decision {
  return applyDayMode(baseRecommend(input, t), input.dayMode ?? 'normal', input, t)
}

function baseRecommend(input: RecommendInput, t: Thresholds): Decision {
  const { history, target } = input
  const trend = detectTrend(history, t)
  const reasons: Reason[] = []
  const latest = history[history.length - 1]

  if (!latest) {
    return {
      action: 'establish_baseline',
      suggestedWeight: null,
      targetReps: Array(target.sets).fill(target.repMin),
      trend,
      reasons: [{ code: 'no_history', repMin: target.repMin, repMax: target.repMax }],
      review: [],
      lastWeight: null,
    }
  }

  const prev = history.length > 1 ? history[history.length - 2] : null
  const current = latest.workingWeight
  const reps = latest.workingSets.map(s => s.reps)
  const comparison = prev ? comparePerformances(prev, latest, t) : null
  if (comparison) reasons.push({ code: 'vs_previous', comparison })

  let action: Action
  let weight: number = current
  const step = stepFor(reps, target.measure)
  let targetReps = nextRepTargets(reps, target.sets, target.repMin, target.repMax, step)

  const workingSetsDone = latest.workingSets.length
  // "At the top" allows one rep short in total (e.g. 10/10/10/9 on a 6–10 range): waiting
  // for a perfect session at the ceiling made load jumps far too rare.
  const shortOfTop = reps.slice(0, target.sets).reduce((a, r) => a + Math.max(0, target.repMax - r), 0)
  const hitTop = workingSetsDone >= target.sets && shortOfTop <= (target.measure === 'seconds' ? 0 : 1)
  const belowCount = reps.filter(r => r < target.repMin).length
  const mostlyBelow = belowCount >= Math.ceil(Math.min(workingSetsDone, target.sets) / 2)

  if (latest.painFlag) {
    action = 'hold_pain'
    reasons.push({ code: 'pain_reported' })
  } else if (latest.techniqueOk === false) {
    action = 'hold_technique'
    reasons.push({ code: 'technique_flagged' })
  } else if (input.config.policy === 'manual') {
    action = 'maintain'
    reasons.push({ code: 'manual_policy' })
  } else if (mostlyBelow) {
    // Scenario D. Never increase; reduce only after a second session below the floor at this load.
    reasons.push({ code: 'below_range', reps, repMin: target.repMin })
    const prevAlsoBelow =
      prev !== null && prev.workingWeight === current &&
      prev.workingSets.filter(s => s.reps < target.repMin).length >= Math.ceil(prev.workingSets.length / 2)
    if (prevAlsoBelow && input.config.policy === 'double') {
      action = 'reduce_load'
      weight = reduceLoad(current, input, t)
      reasons.push({ code: 'below_range_repeat' })
      targetReps = Array(target.sets).fill(target.repMin)
    } else {
      action = 'maintain'
      if (prev && prev.workingWeight < current) reasons.push({ code: 'new_load', from: prev.workingWeight, to: current })
      targetReps = Array(target.sets).fill(target.repMin)
    }
    if (target.restSeconds) reasons.push({ code: 'rest_check', restSeconds: target.restSeconds })
  } else if (workingSetsDone < target.sets && reps.every(r => r >= target.repMax - (target.measure === 'seconds' ? 0 : 1))) {
    action = 'maintain'
    reasons.push({ code: 'incomplete', completed: workingSetsDone, planned: target.sets })
  } else if (hitTop) {
    // Scenario A.
    const exceededBy = Math.min(...reps) - target.repMax
    reasons.push({ code: 'hit_top', sets: workingSetsDone, repMax: target.repMax, exceededBy })
    if (input.config.policy === 'reps_only') {
      action = 'maintain'
      reasons.push({ code: 'reps_only_ceiling', repMax: target.repMax })
      targetReps = Array(target.sets).fill(target.repMax)
    } else if (target.priority === 'primary' && latest.avgRir !== null && latest.avgRir <= t.maxEffortRir) {
      action = 'maintain'
      reasons.push({ code: 'max_effort_compound', avgRir: latest.avgRir })
      targetReps = Array(target.sets).fill(target.repMax)
    } else {
      action = 'increase_load'
      const steps = exceededBy >= t.doubleJumpExcessReps ? 2 : 1
      weight = increaseLoad(current, steps, input, t, reasons)
      targetReps = Array(target.sets).fill(target.repMin)
    }
  } else {
    // Scenario B/C: in range — keep the load, chase reps. If reps dropped clearly versus
    // the previous session or a set slipped under the floor (Scenario D), hold and review rest.
    reasons.push({ code: 'within_range', reps, repMin: target.repMin, repMax: target.repMax })
    if (comparison?.verdict === 'worse' || belowCount > 0) {
      action = 'maintain'
      if (target.restSeconds) reasons.push({ code: 'rest_check', restSeconds: target.restSeconds })
    } else {
      action = 'increase_reps'
    }
    if (prev && comparison && prev.workingWeight < current) {
      reasons.push({ code: 'load_change_not_regression', from: prev.workingWeight, to: current, scoreChangePct: comparison.scoreChangePct })
    }
  }

  // Trend overlays (Scenarios E/F). Declining performance blocks load increases.
  reasons.push({ code: 'trend', trend })
  if (trend.status === 'declining' && action === 'increase_load') {
    action = 'maintain'
    weight = current
    targetReps = nextRepTargets(reps, target.sets, target.repMin, target.repMax, step)
    reasons.push({ code: 'decline_blocks_increase' })
  }

  const rec = input.recovery
  if (rec && (rec.energy === 'low' || rec.sleep === 'poor' || rec.soreness === 'high' || rec.painNote)) {
    reasons.push({ code: 'recovery_context', recovery: rec })
  }

  return {
    action,
    suggestedWeight: round2(Math.max(0, weight)),
    targetReps,
    trend,
    reasons,
    review: reviewFor(trend.status),
    lastWeight: current,
  }
}
