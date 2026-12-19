import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  comparePerformances, detectTrend, explain, normalizePerformance, recommend, nextRepTargets, suggestDayMode,
  type LoggedSet, type Performance, type ProgressionConfig, type Target,
} from './index'
import { addDays } from '../dates'

const ROW: Target = { sets: 4, repMin: 6, repMax: 10, priority: 'primary', restSeconds: 150 }
const DOUBLE: ProgressionConfig = { policy: 'double', increment: 5, maxIncreasePct: 10 }

let seq = 0
function perf(weight: number | number[], reps: number[], opts: Partial<{
  date: string; warmups: number; rir: number | null; painFlag: boolean; techniqueOk: boolean | null;
  plannedSets: number; equipmentKey: string; isBodyweight: boolean; unit: 'lb' | 'kg'
}> = {}): Performance {
  const weights = Array.isArray(weight) ? weight : reps.map(() => weight)
  const sets: LoggedSet[] = [
    ...Array.from({ length: opts.warmups ?? 0 }, () => ({
      kind: 'warmup' as const, weight: 45, unit: 'lb' as const, reps: 10, rir: null, completed: true, skipped: false,
    })),
    ...reps.map((r, i) => ({
      kind: 'working' as const, weight: weights[i], unit: opts.unit ?? ('lb' as const), reps: r,
      rir: opts.rir ?? null, completed: true, skipped: false,
    })),
  ]
  const p = normalizePerformance({
    sessionId: `s${++seq}`, date: opts.date ?? '2026-01-05', exerciseId: 'row', equipmentKey: opts.equipmentKey ?? 'default',
    isBodyweight: opts.isBodyweight ?? false, plannedSets: opts.plannedSets ?? 4, repMin: 6, repMax: 10,
    techniqueOk: opts.techniqueOk ?? null, painFlag: opts.painFlag ?? false, sets,
  }, 'lb')
  assert.ok(p)
  return p
}

/** Weekly series starting 2026-01-05. */
function series(entries: Array<[number, number[]]>): Performance[] {
  return entries.map(([w, r], i) => perf(w, r, { date: addDays('2026-01-05', i * 7) }))
}

const rec = (history: Performance[], target = ROW, config = DOUBLE, extra: Partial<Parameters<typeof recommend>[0]> = {}) =>
  recommend({ history, target, config, isBodyweight: false, unit: 'lb', ...extra })

// ── Normalization ───────────────────────────────────────────────────────────

test('normalization ignores warm-ups, skipped and incomplete sets', () => {
  const p = normalizePerformance({
    sessionId: 'x', date: '2026-01-01', exerciseId: 'row', equipmentKey: 'default', isBodyweight: false,
    plannedSets: 4, repMin: 6, repMax: 10, techniqueOk: null, painFlag: false,
    sets: [
      { kind: 'warmup', weight: 95, unit: 'lb', reps: 8, rir: null, completed: true, skipped: false },
      { kind: 'working', weight: 135, unit: 'lb', reps: 10, rir: 2, completed: true, skipped: false },
      { kind: 'working', weight: 135, unit: 'lb', reps: 9, rir: 1, completed: true, skipped: false },
      { kind: 'working', weight: 135, unit: 'lb', reps: null, rir: null, completed: false, skipped: false },
      { kind: 'working', weight: 135, unit: 'lb', reps: 8, rir: null, completed: true, skipped: true },
    ],
  }, 'lb')!
  assert.equal(p.sets.length, 2)
  assert.equal(p.totalReps, 19)
  assert.equal(p.workingWeight, 135)
  assert.equal(p.avgRir, 1.5)
})

test('normalization converts kg sets into the analysis unit', () => {
  const p = perf(60, [8, 8], { unit: 'kg' })
  assert.ok(Math.abs(p.workingWeight - 132.28) < 0.01)
})

test('nothing logged → null (missing sets / abandoned exercise)', () => {
  const p = normalizePerformance({
    sessionId: 'x', date: '2026-01-01', exerciseId: 'row', equipmentKey: 'default', isBodyweight: false,
    plannedSets: 4, repMin: 6, repMax: 10, techniqueOk: null, painFlag: false, sets: [],
  }, 'lb')
  assert.equal(p, null)
})

test('bodyweight exercise with no added load is usable and scores positively', () => {
  const p = normalizePerformance({
    sessionId: 'x', date: '2026-01-01', exerciseId: 'pullup', equipmentKey: 'default', isBodyweight: true,
    plannedSets: 4, repMin: 6, repMax: 12, techniqueOk: null, painFlag: false,
    sets: [{ kind: 'working', weight: null, unit: 'lb', reps: 8, rir: null, completed: true, skipped: false }],
  }, 'lb')!
  assert.equal(p.workingWeight, 0)
  assert.ok(p.score > 180)
})

// ── Scenario A ──────────────────────────────────────────────────────────────

test('Scenario A: target exceeded → small load increase rounded to equipment increment', () => {
  const d = rec(series([[135, [10, 9, 8, 8]], [135, [12, 11, 11, 10]]]))
  assert.equal(d.action, 'increase_load')
  assert.equal(d.suggestedWeight, 140)
  assert.equal(d.suggestedWeight! % 5, 0)
})

test('Scenario A: large excess allows two increments but respects the % cap', () => {
  const d = rec(series([[135, [13, 13, 13, 13]]]))
  assert.equal(d.action, 'increase_load')
  assert.equal(d.suggestedWeight, 145)
  const light = rec(series([[20, [14, 14, 14, 14]]]), { ...ROW, priority: 'accessory' }, { ...DOUBLE, increment: 5 })
  // 10% of 20 lb is 2 lb, so cap to the minimum achievable single increment.
  assert.equal(light.suggestedWeight, 25)
})

test('Scenario A: no increase when pain or technique problems were reported', () => {
  const pain = rec([perf(135, [12, 11, 11, 10], { painFlag: true })])
  assert.equal(pain.action, 'hold_pain')
  assert.equal(pain.suggestedWeight, 135)
  const tech = rec([perf(135, [12, 11, 11, 10], { techniqueOk: false })])
  assert.equal(tech.action, 'hold_technique')
  assert.equal(tech.suggestedWeight, 135)
})

test('Scenario A: maximal effort on a compound lift consolidates before increasing', () => {
  const d = rec([perf(135, [10, 10, 10, 10], { rir: 0 })])
  assert.equal(d.action, 'maintain')
  assert.equal(d.suggestedWeight, 135)
  const iso = rec([perf(30, [15, 15, 15], { rir: 0, plannedSets: 3 })], { sets: 3, repMin: 12, repMax: 15, priority: 'accessory', restSeconds: 60 })
  assert.equal(iso.action, 'increase_load')
})

test('kg users get kg increments', () => {
  const d = recommend({
    history: [perf(60, [10, 10, 10, 10])], target: ROW, config: { policy: 'double', increment: 2.5, maxIncreasePct: 10 },
    isBodyweight: false, unit: 'lb',
  })
  assert.equal(d.suggestedWeight, 62.5)
})

// ── Scenario B ──────────────────────────────────────────────────────────────

test('Scenario B: progress within range → keep weight, chase reps', () => {
  const h = series([[135, [10, 9, 8, 8]], [135, [10, 10, 9, 9]]])
  const c = comparePerformances(h[0], h[1])
  assert.equal(c.verdict, 'better')
  assert.equal(c.repsDelta, 3)
  const d = rec(h)
  assert.equal(d.action, 'increase_reps')
  assert.equal(d.suggestedWeight, 135)
  assert.deepEqual(d.targetReps, [10, 10, 10, 10])
})

test('rep targets add one rep to the two weakest sets, capped at the ceiling', () => {
  assert.deepEqual(nextRepTargets([10, 9, 8, 8], 4, 6, 10), [10, 9, 9, 9])
  assert.deepEqual(nextRepTargets([10, 10], 4, 6, 10), [10, 10, 7, 7]) // missing sets start at the floor
})

// ── Scenario C ──────────────────────────────────────────────────────────────

test('Scenario C: heavier load with fewer reps is not regression', () => {
  const h = series([[135, [10]], [140, [8]]])
  const c = comparePerformances(h[0], h[1])
  assert.equal(c.sameLoad, false)
  assert.notEqual(c.verdict, 'worse')
  const d = rec(h, { ...ROW, sets: 1 })
  assert.equal(d.action, 'increase_reps')
  assert.equal(d.suggestedWeight, 140)
  assert.ok(d.reasons.some(r => r.code === 'load_change_not_regression'))
})

// ── Scenario D ──────────────────────────────────────────────────────────────

test('Scenario D: underperformance → never an increase; first time holds the load', () => {
  const h = series([[135, [10, 9, 8, 8]], [135, [8, 7, 6, 5]]])
  assert.equal(comparePerformances(h[0], h[1]).verdict, 'worse')
  const d = rec(h)
  assert.equal(d.action, 'maintain')
  assert.equal(d.suggestedWeight, 135)
  assert.ok(d.reasons.some(r => r.code === 'rest_check'))
  const bad = rec(series([[135, [10, 9, 8, 8]], [140, [6, 5, 5, 4]]]))
  assert.equal(bad.action, 'maintain')
  assert.equal(bad.suggestedWeight, 140)
  assert.ok(bad.reasons.some(r => r.code === 'new_load'))
  assert.ok(bad.reasons.some(r => r.code === 'rest_check'))
})

test('Scenario D: two sessions below the floor at one load → modest reduction', () => {
  const d = rec(series([[140, [6, 5, 5, 4]], [140, [5, 5, 4, 4]]]))
  assert.equal(d.action, 'reduce_load')
  assert.equal(d.suggestedWeight, 125) // 140 × 0.9 = 126 → nearest 5
  assert.ok(d.suggestedWeight! >= 140 * 0.85)
})

test('incomplete session at the ceiling holds the load', () => {
  const d = rec([perf(135, [10, 10], { plannedSets: 4 })])
  assert.equal(d.action, 'maintain')
  assert.ok(d.reasons.some(r => r.code === 'incomplete'))
})

// ── Trends: Scenarios E/F ───────────────────────────────────────────────────

test('a single poor workout is not a plateau or decline', () => {
  const h = series([[135, [8, 8, 7, 7]], [135, [9, 8, 8, 7]], [135, [9, 9, 8, 8]], [135, [6, 6, 5, 5]]])
  const t = detectTrend(h)
  assert.notEqual(t.status, 'declining')
  assert.notEqual(t.status, 'possible_plateau')
})

test('too little data → insufficient_data', () => {
  assert.equal(detectTrend(series([[135, [8, 8, 8, 8]], [135, [9, 8, 8, 8]]])).status, 'insufficient_data')
})

test('steady improvement → progressing', () => {
  const h = series([[135, [8, 8, 7, 7]], [135, [9, 8, 8, 7]], [135, [9, 9, 8, 8]], [135, [10, 9, 9, 8]], [135, [10, 10, 9, 9]]])
  assert.equal(detectTrend(h).status, 'progressing')
})

test('Scenario E: repeated plateau is flagged with review suggestions (no auto calories/volume)', () => {
  const flat: Array<[number, number[]]> = Array.from({ length: 5 }, () => [135, [9, 8, 8, 8]])
  const t = detectTrend(series(flat))
  assert.equal(t.status, 'possible_plateau')
  const d = rec(series(flat))
  assert.ok(d.review.includes('food'))
  assert.ok(d.review.includes('sleep'))
  const text = explain(d, 'lb', false).explanation.join(' ')
  assert.match(text, /Possible plateau/)
  assert.doesNotMatch(text, /eat more|add (a )?set|increase volume/i)
})

test('Scenario E: long stall → persistent plateau', () => {
  const flat: Array<[number, number[]]> = Array.from({ length: 8 }, () => [135, [9, 8, 8, 8]])
  assert.equal(detectTrend(series(flat)).status, 'persistent_plateau')
})

test('plateau requires elapsed time, not just session count (twice-weekly lifts)', () => {
  const h = Array.from({ length: 4 }, (_, i) => perf(135, [9, 8, 8, 8], { date: addDays('2026-01-05', i * 3) }))
  assert.equal(detectTrend(h).status, 'stable')
})

test('Scenario F: multiple declining sessions → declining, and load increases are blocked', () => {
  const h = series([[135, [10, 10, 9, 9]], [135, [10, 10, 10, 9]], [135, [10, 10, 10, 10]], [135, [8, 7, 7, 6]], [135, [7, 7, 6, 6]]])
  assert.equal(detectTrend(h).status, 'declining')
  const d = rec(h)
  assert.notEqual(d.action, 'increase_load')
  assert.ok(d.review.includes('fatigue'))

  // Even when the latest session hit the ceiling, a declining trend blocks the increase.
  const h2 = series([[200, [10, 10, 10, 10]], [200, [10, 10, 10, 10]], [185, [10, 10, 10, 10]], [185, [10, 10, 10, 10]]])
  const t2 = detectTrend(h2)
  assert.equal(t2.status, 'declining')
  const d2 = rec(h2)
  assert.equal(d2.action, 'maintain')
  assert.ok(d2.reasons.some(r => r.code === 'decline_blocks_increase'))
})

test('one unusually strong day does not create a false plateau afterwards', () => {
  const h = series([[135, [8, 8, 8, 8]], [135, [9, 8, 8, 8]], [135, [12, 12, 11, 11]], [135, [9, 9, 8, 8]], [135, [9, 9, 9, 8]]])
  assert.notEqual(detectTrend(h).status, 'possible_plateau')
})

test('sessions with too few completed sets are excluded from trends', () => {
  const h = [
    ...series([[135, [9, 8, 8, 8]], [135, [9, 9, 8, 8]]]),
    perf(135, [5], { date: '2026-01-19', plannedSets: 4 }),
  ]
  assert.equal(detectTrend(h).sessionsConsidered, 2)
})

// ── Misc requirements ───────────────────────────────────────────────────────

test('no history → baseline with no invented weight', () => {
  const d = rec([])
  assert.equal(d.action, 'establish_baseline')
  assert.equal(d.suggestedWeight, null)
})

test('manual and reps-only policies never add load', () => {
  assert.equal(rec([perf(135, [12, 12, 12, 12])], ROW, { ...DOUBLE, policy: 'manual' }).suggestedWeight, 135)
  const r = rec([perf(135, [12, 12, 12, 12])], ROW, { ...DOUBLE, policy: 'reps_only' })
  assert.equal(r.action, 'maintain')
  assert.equal(r.suggestedWeight, 135)
})

test('bodyweight pull-ups progress from BW to BW + one increment', () => {
  const p = normalizePerformance({
    sessionId: 'x', date: '2026-01-01', exerciseId: 'pullup', equipmentKey: 'default', isBodyweight: true,
    plannedSets: 4, repMin: 6, repMax: 12, techniqueOk: null, painFlag: false,
    sets: [12, 12, 12, 12].map(r => ({ kind: 'working' as const, weight: 0, unit: 'lb' as const, reps: r, rir: 2, completed: true, skipped: false })),
  }, 'lb')!
  const d = recommend({ history: [p], target: { sets: 4, repMin: 6, repMax: 12, priority: 'primary', restSeconds: 120 }, config: DOUBLE, isBodyweight: true, unit: 'lb' })
  assert.equal(d.action, 'increase_load')
  assert.equal(d.suggestedWeight, 5)
  assert.equal(explain(d, 'lb', true).summary, 'Increase to BW+5 lb.')
})

test('recommendations never jump more than the configured cap', () => {
  for (const w of [45, 95, 135, 225, 315]) {
    const d = rec([perf(w, [20, 20, 20, 20])], ROW, DOUBLE)
    const capped = Math.max(5, w * 0.1)
    assert.ok(d.suggestedWeight! - w <= capped + 1e-9, `jump from ${w} to ${d.suggestedWeight}`)
  }
})

test('recovery context is mentioned but does not change the action', () => {
  const h = series([[135, [10, 9, 8, 8]], [135, [12, 11, 11, 10]]])
  const d = rec(h, ROW, DOUBLE, { recovery: { energy: 'low', sleep: 'poor', soreness: null, painNote: null } })
  assert.equal(d.action, 'increase_load')
  assert.match(explain(d, 'lb', false).explanation.join(' '), /context, not necessarily the cause/)
})

test('every recommendation has a human-readable summary and explanation', () => {
  const d = explain(rec(series([[135, [10, 9, 8, 8]], [135, [10, 10, 9, 9]]])), 'lb', false)
  assert.equal(d.summary, 'Stay at 135 lb, aim for 10/10/10/10.')
  assert.ok(d.explanation.length >= 2)
})

// ── Day mode (readiness-driven overload) ────────────────────────────────────

test('near the top (one rep short in total) now counts as hitting the ceiling', () => {
  const d = rec([perf(135, [10, 10, 10, 9])])
  assert.equal(d.action, 'increase_load')
  assert.equal(d.suggestedWeight, 140)
})

test('push: within two reps of the ceiling on every set → add weight today', () => {
  const h = [perf(135, [9, 9, 8, 8])]
  assert.equal(rec(h).action, 'increase_reps')
  const d = rec(h, ROW, DOUBLE, { dayMode: 'push' })
  assert.equal(d.action, 'increase_load')
  assert.equal(d.suggestedWeight, 140)
  assert.deepEqual(d.targetReps, [6, 6, 6, 6])
  assert.equal(d.dayMode, 'push')
})

test('push: far from the ceiling → +1 rep on every set instead of two', () => {
  const d = rec([perf(135, [7, 7, 6, 6])], ROW, DOUBLE, { dayMode: 'push' })
  assert.equal(d.action, 'increase_reps')
  assert.equal(d.suggestedWeight, 135)
  assert.deepEqual(d.targetReps, [8, 8, 7, 7])
})

test('reps: an earned load jump becomes more reps at the same weight', () => {
  const d = rec([perf(135, [10, 10, 10, 10])], ROW, DOUBLE, { dayMode: 'reps' })
  assert.equal(d.action, 'increase_reps')
  assert.equal(d.suggestedWeight, 135)
  assert.deepEqual(d.targetReps, [11, 11, 11, 11])
})

test('hold: repeat last load and reps', () => {
  const d = rec([perf(135, [10, 10, 10, 10])], ROW, DOUBLE, { dayMode: 'hold' })
  assert.equal(d.action, 'maintain')
  assert.equal(d.suggestedWeight, 135)
  assert.deepEqual(d.targetReps, [10, 10, 10, 10])
})

test('light: ~10% lighter, rounded to the increment, same reps', () => {
  const d = rec([perf(135, [9, 9, 8, 8])], ROW, DOUBLE, { dayMode: 'light' })
  assert.equal(d.action, 'light_day')
  assert.equal(d.suggestedWeight, 120)
  assert.deepEqual(d.targetReps, [9, 9, 8, 8])
})

test('day modes never override pain, technique or a missing baseline', () => {
  const pain = rec([perf(135, [9, 9, 9, 9], { painFlag: true })], ROW, DOUBLE, { dayMode: 'push' })
  assert.equal(pain.action, 'hold_pain')
  assert.equal(pain.suggestedWeight, 135)
  const none = rec([], ROW, DOUBLE, { dayMode: 'push' })
  assert.equal(none.action, 'establish_baseline')
})

test('push never adds load while declining', () => {
  const h = series([[200, [10, 10, 10, 10]], [200, [10, 10, 10, 10]], [185, [10, 10, 10, 10]], [185, [10, 10, 10, 10]]])
  assert.equal(detectTrend(h).status, 'declining')
  const d = rec(h, ROW, DOUBLE, { dayMode: 'push' })
  assert.equal(d.suggestedWeight, 185)
  assert.notEqual(d.action, 'increase_load')
})

test('timed holds progress in ~5% steps, not one second', () => {
  const plank = { sets: 2, repMin: 60, repMax: 1200, priority: 'secondary' as const, restSeconds: 180, measure: 'seconds' as const }
  const reps = { policy: 'reps_only' as const, increment: 5, maxIncreasePct: 10 }
  const d = recommend({ history: [perf(0, [300, 240], { isBodyweight: true, plannedSets: 2 })], target: plank, config: reps, isBodyweight: true, unit: 'lb' })
  assert.deepEqual(d.targetReps, [315, 255])
  const push = recommend({ history: [perf(0, [300, 240], { isBodyweight: true, plannedSets: 2 })], target: plank, config: reps, isBodyweight: true, unit: 'lb', dayMode: 'push' })
  assert.deepEqual(push.targetReps, [315, 255])
})

test('suggested day mode follows readiness, pain and recent rest', () => {
  assert.equal(suggestDayMode({ readiness: 'fresh', painToday: false, recentRest: null }).mode, 'push')
  assert.equal(suggestDayMode({ readiness: 'normal', painToday: false, recentRest: null }).mode, 'normal')
  assert.equal(suggestDayMode({ readiness: 'rundown', painToday: false, recentRest: null }).mode, 'hold')
  assert.equal(suggestDayMode({ readiness: 'fresh', painToday: true, recentRest: null }).mode, 'light')
  assert.equal(suggestDayMode({ readiness: 'fresh', painToday: false, recentRest: { reason: 'pain', daysAgo: 1 } }).mode, 'light')
  assert.equal(suggestDayMode({ readiness: 'normal', painToday: false, recentRest: { reason: 'sick', daysAgo: 1 } }).mode, 'hold')
  assert.equal(suggestDayMode({ readiness: 'normal', painToday: false, recentRest: { reason: 'tired', daysAgo: 1 } }).mode, 'push')
  assert.equal(suggestDayMode({ readiness: null, painToday: false, recentRest: null }).mode, 'normal')
})
