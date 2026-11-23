import { convert, type Unit } from '../units'
import { THRESHOLDS, type Thresholds } from './config'
import type { NormalizedSet, Performance, PerformanceInput } from './types'

/** Epley estimate. Reported as an estimate only; less reliable above ~12 reps. */
export function epley(load: number, reps: number): number {
  if (reps <= 0) return 0
  if (reps === 1) return load
  return load * (1 + reps / 30)
}

/** Load used for strength estimates: bodyweight exercises add a fixed reference. */
export function effectiveLoad(weight: number, isBodyweight: boolean, unit: Unit, t: Thresholds = THRESHOLDS): number {
  return isBodyweight ? weight + convert(t.bodyweightReferenceLb, 'lb', unit) : weight
}

function mostCommonWeight(sets: NormalizedSet[]): number {
  const counts = new Map<number, number>()
  for (const s of sets) counts.set(s.weight, (counts.get(s.weight) ?? 0) + 1)
  let best = sets[0].weight
  let bestCount = 0
  counts.forEach((count, weight) => {
    if (count > bestCount || (count === bestCount && weight > best)) {
      best = weight
      bestCount = count
    }
  })
  return best
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Reduce a logged exercise to comparable numbers: completed working sets only (warm-ups,
 * skipped and empty sets are dropped), all in `unit`. Returns null when nothing usable
 * was logged. Bodyweight exercises with no weight entered are treated as +0.
 */
export function normalizePerformance(
  input: PerformanceInput,
  unit: Unit,
  t: Thresholds = THRESHOLDS,
): Performance | null {
  const sets: NormalizedSet[] = input.sets
    .filter(s => s.kind === 'working' && s.completed && !s.skipped && (s.reps ?? 0) > 0)
    .filter(s => s.weight !== null || input.isBodyweight)
    .map(s => ({
      weight: round2(convert(s.weight ?? 0, s.unit, unit)),
      reps: s.reps as number,
      rir: s.rir,
    }))
  if (sets.length === 0) return null

  const workingWeight = mostCommonWeight(sets)
  const e1rms = sets.map(s => epley(effectiveLoad(s.weight, input.isBodyweight, unit, t), s.reps))
  const rirs = sets.map(s => s.rir).filter((r): r is number => r !== null)

  return {
    sessionId: input.sessionId,
    date: input.date,
    exerciseId: input.exerciseId,
    equipmentKey: input.equipmentKey,
    isBodyweight: input.isBodyweight,
    plannedSets: input.plannedSets,
    repMin: input.repMin,
    repMax: input.repMax,
    techniqueOk: input.techniqueOk,
    painFlag: input.painFlag,
    sets,
    workingWeight,
    workingSets: sets.filter(s => s.weight === workingWeight),
    totalReps: sets.reduce((a, s) => a + s.reps, 0),
    volume: round2(sets.reduce((a, s) => a + s.weight * s.reps, 0)),
    bestE1rm: round2(Math.max(...e1rms)),
    score: round2(e1rms.reduce((a, b) => a + b, 0) / e1rms.length),
    avgRir: rirs.length ? rirs.reduce((a, b) => a + b, 0) / rirs.length : null,
  }
}

/** Only same exercise + same equipment configuration are comparable. */
export function comparable(history: Performance[], exerciseId: string, equipmentKey: string): Performance[] {
  return history
    .filter(p => p.exerciseId === exerciseId && p.equipmentKey === equipmentKey)
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1))
}
