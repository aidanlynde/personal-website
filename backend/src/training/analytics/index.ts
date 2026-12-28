// Deterministic analytics over logged training. Pure functions: callers load data.
// Nothing here requires an LLM; ReportData is the stable input an optional AI narrative
// layer could summarise later (see training_reports.narrative).
import { addDays, weekStart } from '../dates'
import {
  comparable, comparePerformances, detectTrend, reviewText, TREND_LABEL,
  type Performance, type ReviewTopic, type TrendStatus,
} from '../progression'

export interface ExerciseMeta {
  id: string
  name: string
  muscleGroup: string
  isPriority: boolean
  isBodyweight: boolean
}

export interface SessionMeta {
  id: string
  date: string
  name: string
  templateId: string | null
  isRequired: boolean
  kind: string
  status: 'in_progress' | 'completed' | 'abandoned'
}

export interface RecoveryMeta {
  date: string
  energy: string | null
  sleep: string | null
  soreness: string | null
  painNote: string | null
}

export interface SaunaMeta {
  date: string
  completed: boolean
  durationMinutes: number | null
}

export interface PR {
  sessionId: string
  date: string
  exerciseId: string
  kind: 'e1rm' | 'load' | 'reps'
  value: number
  previous: number
  reps?: number
  weight?: number
}

// ── Personal records ────────────────────────────────────────────────────────

/**
 * Records within each comparable group (exercise + equipment). The first session only
 * establishes a baseline. Kinds: heavier working load; higher estimated 1RM (an
 * estimate — not a tested max); more reps at the same top load.
 */
export function detectPRs(perfsAsc: Performance[]): PR[] {
  const groups = new Map<string, Performance[]>()
  for (const p of perfsAsc) {
    const k = `${p.exerciseId}|${p.equipmentKey}`
    groups.set(k, [...(groups.get(k) ?? []), p])
  }
  const prs: PR[] = []
  groups.forEach(list => {
    const sorted = comparable(list, list[0].exerciseId, list[0].equipmentKey)
    let maxLoad = sorted[0].workingWeight
    let maxE1rm = sorted[0].bestE1rm
    const repsAt = new Map<number, number>()
    const recordReps = (p: Performance) => p.sets.forEach(s => repsAt.set(s.weight, Math.max(repsAt.get(s.weight) ?? 0, s.reps)))
    recordReps(sorted[0])
    for (const p of sorted.slice(1)) {
      const base = { sessionId: p.sessionId, date: p.date, exerciseId: p.exerciseId }
      const topSet = p.sets.reduce((a, s) => (s.weight > a.weight || (s.weight === a.weight && s.reps > a.reps) ? s : a), p.sets[0])
      if (p.workingWeight > maxLoad) {
        prs.push({ ...base, kind: 'load', value: p.workingWeight, previous: maxLoad })
      } else if (topSet.reps > (repsAt.get(topSet.weight) ?? Infinity)) {
        prs.push({ ...base, kind: 'reps', value: topSet.reps, previous: repsAt.get(topSet.weight)!, weight: topSet.weight })
      }
      if (p.bestE1rm > maxE1rm * 1.005) prs.push({ ...base, kind: 'e1rm', value: p.bestE1rm, previous: maxE1rm })
      maxLoad = Math.max(maxLoad, p.workingWeight)
      maxE1rm = Math.max(maxE1rm, p.bestE1rm)
      recordReps(p)
    }
  })
  return prs.sort((a, b) => (a.date < b.date ? 1 : -1))
}

// ── Shared helpers ──────────────────────────────────────────────────────────

/** A session "counts" when completed, or when paused with at least one logged working set. */
export function countsAsDone(s: SessionMeta, perfs: Performance[]): boolean {
  if (s.status === 'completed') return true
  return s.status === 'in_progress' && perfs.some(p => p.sessionId === s.id)
}

/**
 * Required-session adherence for one week. Each deliberate rest day (logged with a
 * reason) excuses one required session that wasn't done, so resting never reads as
 * missed work: `planned` is what was still expected after rest days.
 */
export function adherence(sessions: SessionMeta[], perfs: Performance[], plannedRequired: number, restDays = 0) {
  const done = sessions.filter(s => countsAsDone(s, perfs))
  // Each required template counts once per week (the weekend session can move days).
  const requiredDone = new Set(done.filter(s => s.isRequired).map(s => s.templateId ?? s.id)).size
  const completedRequired = Math.min(requiredDone, plannedRequired)
  const excused = Math.min(restDays, plannedRequired - completedRequired)
  const planned = plannedRequired - excused
  return {
    planned,
    scheduled: plannedRequired,
    rested: restDays,
    excused,
    completedRequired,
    completedOptional: done.filter(s => !s.isRequired).length,
    pct: planned ? Math.round((completedRequired / planned) * 100) : plannedRequired ? 100 : null,
  }
}

function volumeByMuscle(perfs: Performance[], meta: Map<string, ExerciseMeta>) {
  const m = new Map<string, { sets: number; reps: number }>()
  for (const p of perfs) {
    const muscle = meta.get(p.exerciseId)?.muscleGroup ?? 'other'
    const cur = m.get(muscle) ?? { sets: 0, reps: 0 }
    m.set(muscle, { sets: cur.sets + p.sets.length, reps: cur.reps + p.totalReps })
  }
  return Array.from(m.entries()).map(([muscle, v]) => ({ muscle, ...v })).sort((a, b) => b.sets - a.sets)
}

interface ExerciseTrend {
  exerciseId: string
  name: string
  status: TrendStatus
  label: string
  sessionsSinceImprovement: number
}

function trendsAsOf(history: Performance[], exerciseIds: string[], meta: Map<string, ExerciseMeta>): ExerciseTrend[] {
  return exerciseIds.map(id => {
    const mine = history.filter(p => p.exerciseId === id)
    // Use the most recently used equipment configuration for this exercise.
    const key = mine.at(-1)?.equipmentKey ?? 'default'
    const t = detectTrend(comparable(mine, id, key))
    return { exerciseId: id, name: meta.get(id)?.name ?? 'Exercise', status: t.status, label: TREND_LABEL[t.status], sessionsSinceImprovement: t.sessionsSinceImprovement }
  })
}

const uniq = <T,>(xs: T[]) => Array.from(new Set(xs))

function recoverySummary(recovery: RecoveryMeta[], sauna: SaunaMeta[]) {
  const tally = (key: 'energy' | 'sleep' | 'soreness') => {
    const out: Record<string, number> = {}
    for (const r of recovery) if (r[key]) out[r[key]!] = (out[r[key]!] ?? 0) + 1
    return out
  }
  const done = sauna.filter(s => s.completed)
  return {
    checkIns: recovery.length,
    energy: tally('energy'),
    sleep: tally('sleep'),
    soreness: tally('soreness'),
    painNotes: recovery.filter(r => r.painNote).map(r => ({ date: r.date, note: r.painNote! })),
    saunaSessions: done.length,
    saunaMinutes: done.reduce((a, s) => a + (s.durationMinutes ?? 0), 0),
  }
}

export interface DayCell {
  date: string
  sessions: { name: string; required: boolean }[]
  sets: number
  sleep: string | null
  energy: string | null
  soreness: string | null
  sauna: boolean
}

/** One entry per calendar day in [start, end] — feeds the day-strip / calendar visuals. */
export function dailyCells(input: ReportInput): DayCell[] {
  const out: DayCell[] = []
  for (let d = input.start; d <= input.end; d = addDays(d, 1)) {
    const rec = input.recovery.find(r => r.date === d)
    out.push({
      date: d,
      sessions: input.sessions.filter(s => s.date === d && countsAsDone(s, input.perfsInPeriod)).map(s => ({ name: s.name, required: s.isRequired })),
      sets: input.perfsInPeriod.filter(p => p.date === d).reduce((a, p) => a + p.sets.length, 0),
      sleep: rec?.sleep ?? null,
      energy: rec?.energy ?? null,
      soreness: rec?.soreness ?? null,
      sauna: input.sauna.some(x => x.date === d && x.completed),
    })
  }
  return out
}

// ── Weekly ──────────────────────────────────────────────────────────────────

export interface ReportInput {
  start: string
  end: string
  sessions: SessionMeta[] // sessions within the period
  perfsInPeriod: Performance[]
  historyToEnd: Performance[] // all performances up to period end (for trends / comparisons)
  exercises: ExerciseMeta[]
  plannedRequiredPerWeek: number
  recovery: RecoveryMeta[]
  sauna: SaunaMeta[]
  /** Deliberate rest days in the period. */
  restDays?: { date: string; reason: string; note: string | null }[]
}

export function weeklyReport(input: ReportInput) {
  const meta = new Map(input.exercises.map(e => [e.id, e]))
  const perfs = input.perfsInPeriod
  const adh = adherence(input.sessions, perfs, input.plannedRequiredPerWeek, input.restDays?.length ?? 0)
  const doneIds = uniq(perfs.map(p => p.exerciseId))

  const changes: { exerciseId: string; name: string; isPriority: boolean; changePct: number; verdict: string }[] = []
  const improved: { exerciseId: string; name: string; detail: string }[] = []
  const regressed: { exerciseId: string; name: string; detail: string }[] = []
  for (const id of doneIds) {
    const latest = perfs.filter(p => p.exerciseId === id).at(-1)!
    const prior = input.historyToEnd.filter(p => p.exerciseId === id && p.equipmentKey === latest.equipmentKey && p.date < input.start).at(-1)
    if (!prior) continue
    const c = comparePerformances(prior, latest)
    const name = meta.get(id)?.name ?? 'Exercise'
    const detail = c.sameLoad
      ? `${c.repsDelta > 0 ? '+' : ''}${c.repsDelta} ${Math.abs(c.repsDelta) === 1 ? 'rep' : 'reps'} at the same load`
      : `est. strength ${c.scoreChangePct > 0 ? '+' : ''}${c.scoreChangePct}% (${c.loadChange > 0 ? '+' : ''}${c.loadChange} load)`
    changes.push({ exerciseId: id, name, isPriority: meta.get(id)?.isPriority ?? false, changePct: c.scoreChangePct, verdict: c.verdict })
    if (c.verdict === 'better') improved.push({ exerciseId: id, name, detail })
    if (c.verdict === 'worse') regressed.push({ exerciseId: id, name, detail })
  }

  const prs = detectPRs(input.historyToEnd).filter(p => p.date >= input.start && p.date <= input.end)
  const trends = trendsAsOf(input.historyToEnd, doneIds, meta)
  const flagged = trends.filter(t => ['possible_plateau', 'persistent_plateau', 'declining'].includes(t.status))
  const recovery = recoverySummary(input.recovery, input.sauna)

  const focus: string[] = []
  if (adh.planned && adh.completedRequired < adh.planned) {
    focus.push(`Get all ${adh.planned} main sessions in next week (${adh.completedRequired} done this week).`)
  }
  for (const t of flagged) {
    focus.push(t.status === 'declining'
      ? `${t.name}: declining — hold the load and look at fatigue, sleep and recovery before pushing.`
      : `${t.name}: ${t.label.toLowerCase()} — keep the load, tighten execution and rest; review recovery and food intake.`)
  }
  if ((recovery.sleep.poor ?? 0) >= 2) focus.push('Sleep was poor on several check-ins — worth prioritising.')
  if (!focus.length && perfs.length) focus.push('Keep going — continue double progression on every lift.')

  return {
    kind: 'weekly' as const,
    start: input.start,
    end: input.end,
    adherence: adh,
    sessions: input.sessions.filter(s => countsAsDone(s, perfs)).map(s => ({ id: s.id, date: s.date, name: s.name, required: s.isRequired })),
    workingSets: perfs.reduce((a, p) => a + p.sets.length, 0),
    volumeByMuscle: volumeByMuscle(perfs, meta),
    improved,
    regressed,
    changes: changes.sort((a, b) => b.changePct - a.changePct),
    days: dailyCells(input),
    prs: prs.map(p => ({ ...p, name: meta.get(p.exerciseId)?.name ?? 'Exercise', isBodyweight: meta.get(p.exerciseId)?.isBodyweight ?? false })),
    flagged,
    recovery,
    focus,
  }
}

// ── Monthly ─────────────────────────────────────────────────────────────────

export function monthlyReport(input: ReportInput) {
  const meta = new Map(input.exercises.map(e => [e.id, e]))
  const perfs = input.perfsInPeriod
  const doneIds = uniq(perfs.map(p => p.exerciseId))

  const progression = doneIds.map(id => {
    const mine = perfs.filter(p => p.exerciseId === id)
    const key = mine.at(-1)!.equipmentKey
    const same = comparable(mine, id, key)
    const first = same[0]
    const last = same.at(-1)!
    // Baseline: last comparable session before the month if one exists, else the first in it.
    const before = input.historyToEnd.filter(p => p.exerciseId === id && p.equipmentKey === key && p.date < input.start).at(-1)
    const base = before ?? first
    const pct = base.score ? Math.round(((last.score - base.score) / base.score) * 1000) / 10 : 0
    return {
      exerciseId: id,
      name: meta.get(id)?.name ?? 'Exercise',
      isPriority: meta.get(id)?.isPriority ?? false,
      isBodyweight: meta.get(id)?.isBodyweight ?? false,
      sessions: same.length,
      startWeight: base.workingWeight,
      endWeight: last.workingWeight,
      startE1rm: base.bestE1rm,
      endE1rm: last.bestE1rm,
      changePct: same.length + (before ? 1 : 0) >= 2 ? pct : null,
    }
  }).sort((a, b) => Number(b.isPriority) - Number(a.isPriority) || a.name.localeCompare(b.name))

  // Weekly buckets across the month.
  const weeks: { start: string; sets: number; volume: number; completedRequired: number; planned: number }[] = []
  for (let w = weekStart(input.start); w <= input.end; w = addDays(w, 7)) {
    const wEnd = addDays(w, 6)
    const inWeek = (d: string) => d >= w && d <= wEnd && d >= input.start && d <= input.end
    const wp = perfs.filter(p => inWeek(p.date))
    const adh = adherence(input.sessions.filter(s => inWeek(s.date)), wp, input.plannedRequiredPerWeek,
      input.restDays?.filter(r => inWeek(r.date)).length ?? 0)
    weeks.push({
      start: w,
      sets: wp.reduce((a, p) => a + p.sets.length, 0),
      volume: Math.round(wp.reduce((a, p) => a + p.volume, 0)),
      completedRequired: adh.completedRequired,
      planned: adh.planned,
    })
  }

  const trends = trendsAsOf(input.historyToEnd, doneIds, meta)
  const longPlateaus = trends.filter(t => t.status === 'persistent_plateau')
  const declining = trends.filter(t => t.status === 'declining')
  const possible = trends.filter(t => t.status === 'possible_plateau')
  const totalPlanned = weeks.reduce((a, w) => a + w.planned, 0)
  const totalDone = weeks.reduce((a, w) => a + w.completedRequired, 0)

  const review = new Set<ReviewTopic>()
  const nextBlock: string[] = []
  if (longPlateaus.length) {
    nextBlock.push(`Long plateaus on ${longPlateaus.map(t => t.name).join(', ')} — consider a different rep range or variation for these in the next block.`)
    ;['execution', 'sleep', 'food'].forEach(t => review.add(t as ReviewTopic))
  }
  if (declining.length) {
    nextBlock.push(`Declining: ${declining.map(t => t.name).join(', ')} — consider an easier week before starting the next block.`)
    ;['fatigue', 'recovery'].forEach(t => review.add(t as ReviewTopic))
  }
  if (possible.length) nextBlock.push(`Watch ${possible.map(t => t.name).join(', ')} — possible plateau; keep loads and tighten execution.`)
  if (totalPlanned && totalDone / totalPlanned < 0.75) nextBlock.push('Consistency was below 75% — protecting the 4 main sessions will matter more than any program change.')
  const progressing = progression.filter(p => (p.changePct ?? 0) > 0).map(p => p.name)
  if (progressing.length && !nextBlock.length) nextBlock.push('Most lifts are moving — no programming changes needed; keep the current block running.')
  review.forEach(t => nextBlock.push(reviewText(t)))

  return {
    kind: 'monthly' as const,
    start: input.start,
    end: input.end,
    progression,
    weeks,
    consistency: { planned: totalPlanned, completed: totalDone, pct: totalPlanned ? Math.round((totalDone / totalPlanned) * 100) : null },
    prs: detectPRs(input.historyToEnd).filter(p => p.date >= input.start && p.date <= input.end)
      .map(p => ({ ...p, name: meta.get(p.exerciseId)?.name ?? 'Exercise', isBodyweight: meta.get(p.exerciseId)?.isBodyweight ?? false })),
    trends,
    recovery: recoverySummary(input.recovery, input.sauna),
    days: dailyCells(input),
    nextBlock,
  }
}

export type WeeklyReport = ReturnType<typeof weeklyReport>
export type MonthlyReport = ReturnType<typeof monthlyReport>
