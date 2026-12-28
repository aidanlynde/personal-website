// Day mode: how today's readiness shapes progressive overload.
//
// The base engine (recommend.ts) decides what the logbook says should happen next. The
// day mode then adjusts that for how you actually feel today:
//   push   — fresh: take the load jump as soon as you're close to the top of the range,
//            otherwise add a rep to every set.
//   normal — the base engine's call.
//   reps   — keep the weight; build reps (may run up to two past the range ceiling).
//   hold   — repeat last session's load and reps. Still counts: holding is progress kept.
//   light  — ~10% lighter, same reps. For pain, illness or a return from rest.
// Safety outcomes (pain, technique, repeated misses, no baseline) are never overridden.
import { roundToIncrement } from '../units'
import type { Thresholds } from './config'
import type { Action, DayMode, Decision, Readiness, Reason, RestReason } from './types'
import type { RecommendInput } from './recommend'

export const DAY_MODE_LABEL: Record<DayMode, string> = {
  push: 'Push',
  normal: 'Normal',
  reps: 'Build reps',
  hold: 'Hold',
  light: 'Light',
}

export const DAY_MODE_BLURB: Record<DayMode, string> = {
  push: 'Add weight wherever you’re close to the top of the range; otherwise +1 rep on every set.',
  normal: 'Standard progression: add weight at the top of the range, otherwise chase reps.',
  reps: 'Same weights — build reps instead of adding load.',
  hold: 'Repeat last session. Holding your numbers on a rough day is still progress.',
  light: 'About 10% lighter at the same reps. Drop the last set if anything complains.',
}

export interface DayModeContext {
  readiness: Readiness | null
  /** Something hurts today (check-in pain note). */
  painToday: boolean
  /** Most recent rest day in the last few days with no workout since, if any. */
  recentRest: { reason: RestReason; daysAgo: number } | null
}

/** The default mode for today. The user can always override it with one tap. */
export function suggestDayMode(c: DayModeContext): { mode: DayMode; why: string } {
  if (c.painToday) return { mode: 'light', why: 'Something hurts today — go lighter and skip anything that aggravates it.' }
  if (c.recentRest?.reason === 'pain') return { mode: 'light', why: 'First session back after resting for pain — ease back in.' }
  if (c.recentRest?.reason === 'sick') return { mode: 'hold', why: 'First session back after being sick — repeat your last numbers.' }
  if (c.readiness === 'rundown') return { mode: 'hold', why: 'Run down today — hold your numbers; they still count.' }
  if (c.readiness === 'fresh') return { mode: 'push', why: 'Feeling fresh — push for weight where you’re close.' }
  if (c.recentRest && c.readiness !== null) {
    return { mode: 'push', why: 'You took a rest day — use the extra recovery and push.' }
  }
  if (c.readiness === null) return { mode: 'normal', why: 'No check-in yet — standard progression.' }
  return { mode: 'normal', why: 'Feeling normal — standard progression.' }
}

const SAFETY: Action[] = ['establish_baseline', 'hold_pain', 'hold_technique', 'reduce_load']

/** Rep/second step for one bump: 1 rep, or ~5% (min 5 s) for timed holds. */
export function stepFor(reps: number[], measure: 'reps' | 'seconds' | undefined): number {
  if (measure !== 'seconds') return 1
  const avg = reps.length ? reps.reduce((a, b) => a + b, 0) / reps.length : 0
  return Math.max(5, Math.round((avg * 0.05) / 5) * 5)
}

function bumpAll(reps: number[], sets: number, floor: number, ceiling: number, step: number): number[] {
  return Array.from({ length: sets }, (_, i) => {
    const r = reps[i] ?? floor
    return Math.max(floor, Math.min(ceiling, r + step))
  })
}

export function applyDayMode(d: Decision, mode: DayMode, input: RecommendInput, _t: Thresholds): Decision {
  const latest = input.history[input.history.length - 1]
  if (!latest || mode === 'normal' || SAFETY.includes(d.action) || input.config.policy === 'manual') {
    return mode === 'normal' || !latest ? { ...d, dayMode: mode } : { ...d, dayMode: mode, reasons: [...d.reasons, { code: 'day_mode_blocked', mode }] }
  }
  const { target } = input
  const reps = latest.workingSets.map(s => s.reps)
  const current = latest.workingWeight
  const step = stepFor(reps, target.measure)
  const reasons: Reason[] = [...d.reasons]
  let { action, suggestedWeight: weight, targetReps } = d
  const { increment } = input.config

  switch (mode) {
    case 'push': {
      const closeToTop = reps.length >= target.sets && reps.every(r => r >= target.repMax - 2)
      const canAddLoad = input.config.policy === 'double' && d.trend.status !== 'declining'
      if (canAddLoad && (d.action === 'increase_reps' || d.action === 'maintain') && closeToTop &&
          !d.reasons.some(r => r.code === 'incomplete')) {
        // Fresh and within two reps of the ceiling on every set: take the jump now.
        // One increment: the smallest achievable jump, always within the safety cap's floor.
        action = 'increase_load'
        weight = roundToIncrement(current + increment, increment)
        targetReps = Array(target.sets).fill(Math.max(target.repMin, Math.min(...reps) - 2))
        reasons.push({ code: 'day_mode', mode, detail: 'push_load' })
      } else if (d.action === 'increase_reps' || d.action === 'maintain') {
        action = 'increase_reps'
        weight = current
        targetReps = bumpAll(reps, target.sets, target.repMin, target.repMax + (input.config.policy === 'double' ? 0 : 2 * step), step)
        reasons.push({ code: 'day_mode', mode, detail: 'push_reps' })
      } else {
        reasons.push({ code: 'day_mode', mode, detail: 'unchanged' })
      }
      break
    }
    case 'reps': {
      action = 'increase_reps'
      weight = current
      targetReps = bumpAll(reps, target.sets, target.repMin, target.repMax + 2 * step, step)
      reasons.push({ code: 'day_mode', mode, detail: d.action === 'increase_load' ? 'reps_instead_of_load' : 'reps' })
      break
    }
    case 'hold': {
      action = 'maintain'
      weight = current
      targetReps = Array.from({ length: target.sets }, (_, i) => Math.max(target.repMin, reps[i] ?? target.repMin))
      reasons.push({ code: 'day_mode', mode, detail: 'hold' })
      break
    }
    case 'light': {
      action = 'light_day'
      const lighter = roundToIncrement(current * 0.9, increment)
      weight = current > 0 ? Math.max(0, Math.min(lighter, current - increment)) : 0
      targetReps = Array.from({ length: target.sets }, (_, i) => Math.min(target.repMax, Math.max(target.repMin, reps[i] ?? target.repMin)))
      reasons.push({ code: 'day_mode', mode, detail: 'light' })
      break
    }
  }
  return { ...d, action, suggestedWeight: Math.round(Math.max(0, weight ?? 0) * 100) / 100, targetReps, reasons, dayMode: mode }
}
