import { query } from '../db'
import { addDays, monthEnd, monthStart, todayIn, weekStart, daysBetween } from '../dates'
import {
  adherence, detectPRs, monthlyReport, weeklyReport, type ExerciseMeta, type RecoveryMeta, type ReportInput, type SaunaMeta, type SessionMeta,
} from '../analytics'
import { comparable, detectTrend, TREND_LABEL, type Performance, type Recommendation } from '../progression'
import { nextWorkout, todaysWorkout } from '../schedule'
import type { TrainingUser } from '../user'
import { buildRecommendation, latestRecovery, loadPerformanceInputs, toPerformances } from './history'
import { getActiveProgram, getTemplates, listExercises, type TemplateRow } from './program'
import { readinessFor, restDaysBetween, REST_REASON_LABEL } from './readiness'
import type { DayMode } from '../progression'
import { listSessions } from './sessions'

export async function exerciseMeta(userId: string): Promise<ExerciseMeta[]> {
  const rows = await query<{ id: string; name: string; muscle_group: string; is_priority: boolean; is_bodyweight: boolean }>(
    'SELECT id, name, muscle_group, is_priority, is_bodyweight FROM training_exercises WHERE user_id = $1', [userId])
  return rows.map(r => ({ id: r.id, name: r.name, muscleGroup: r.muscle_group, isPriority: r.is_priority, isBodyweight: r.is_bodyweight }))
}

async function plannedRequiredPerWeek(userId: string): Promise<number> {
  const [r] = await query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM training_workout_templates t JOIN training_programs p ON p.id = t.program_id
     WHERE p.user_id = $1 AND p.is_active AND t.is_required AND NOT t.archived`, [userId])
  return r?.n ?? 0
}

async function sessionsBetween(userId: string, start: string, end: string): Promise<SessionMeta[]> {
  const rows = await query<{ id: string; session_date: string; name: string; template_id: string | null; is_required: boolean; kind: string; status: SessionMeta['status'] }>(
    `SELECT id, session_date, name, template_id, is_required, kind, status FROM training_sessions
     WHERE user_id = $1 AND session_date BETWEEN $2 AND $3 AND status <> 'abandoned' ORDER BY session_date`, [userId, start, end])
  return rows.map(r => ({ id: r.id, date: r.session_date, name: r.name, templateId: r.template_id, isRequired: r.is_required, kind: r.kind, status: r.status }))
}

async function loadReportInput(user: TrainingUser, start: string, end: string): Promise<ReportInput> {
  const [inputs, sessions, exercises, planned, recovery, sauna, restDays] = await Promise.all([
    loadPerformanceInputs(user.id, { until: end }),
    sessionsBetween(user.id, start, end),
    exerciseMeta(user.id),
    plannedRequiredPerWeek(user.id),
    query<{ log_date: string; energy: string | null; sleep: string | null; soreness: string | null; pain_note: string | null }>(
      'SELECT log_date, energy, sleep, soreness, pain_note FROM training_recovery_logs WHERE user_id = $1 AND log_date BETWEEN $2 AND $3',
      [user.id, start, end]),
    query<{ log_date: string; completed: boolean; duration_minutes: number | null }>(
      'SELECT log_date, completed, duration_minutes FROM training_sauna_logs WHERE user_id = $1 AND log_date BETWEEN $2 AND $3',
      [user.id, start, end]),
    restDaysBetween(user.id, start, end),
  ])
  const history = toPerformances(inputs, user.unit)
  return {
    start, end, sessions, exercises, plannedRequiredPerWeek: planned,
    historyToEnd: history,
    perfsInPeriod: history.filter(p => p.date >= start && p.date <= end),
    recovery: recovery.map((r): RecoveryMeta => ({ date: r.log_date, energy: r.energy, sleep: r.sleep, soreness: r.soreness, painNote: r.pain_note })),
    sauna: sauna.map((s): SaunaMeta => ({ date: s.log_date, completed: s.completed, durationMinutes: s.duration_minutes })),
    restDays,
  }
}

/** Closed periods are snapshotted into training_reports; the current period is always live. */
async function snapshot(userId: string, kind: 'weekly' | 'monthly', start: string, end: string, data: unknown, today: string) {
  if (end >= today) return
  await query(
    `INSERT INTO training_reports (user_id, kind, period_start, period_end, data) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id, kind, period_start) DO UPDATE SET data = EXCLUDED.data, generated_at = NOW()`,
    [userId, kind, start, end, JSON.stringify(data)])
}

export async function getWeeklyReport(user: TrainingUser, anyDate: string) {
  const start = weekStart(anyDate)
  const end = addDays(start, 6)
  const report = weeklyReport(await loadReportInput(user, start, end))
  await snapshot(user.id, 'weekly', start, end, report, todayIn(user.timezone))
  return report
}

/**
 * A month's report covers the full Monday–Sunday weeks that START in that month, so every
 * week is scored against a whole week's plan (no partial edge weeks).
 */
export function monthWeeksRange(anyDate: string): { start: string; end: string } {
  const first = monthStart(anyDate)
  const start = weekStart(first) === first ? first : addDays(weekStart(first), 7)
  const end = addDays(weekStart(monthEnd(anyDate)), 6)
  return { start, end }
}

export async function getMonthlyReport(user: TrainingUser, anyDate: string) {
  const { start, end } = monthWeeksRange(anyDate)
  const report = monthlyReport(await loadReportInput(user, start, end))
  await snapshot(user.id, 'monthly', monthStart(anyDate), end, report, todayIn(user.timezone))
  return { ...report, month: monthStart(anyDate) }
}

// ── Exercise progress ───────────────────────────────────────────────────────

export interface SeriesPoint {
  date: string
  sessionId: string
  workingWeight: number
  bestE1rm: number
  score: number
  volume: number
  totalReps: number
  sets: string
  equipmentKey: string
}

export async function exerciseProgress(user: TrainingUser, exerciseId: string) {
  const inputs = await loadPerformanceInputs(user.id, { exerciseIds: [exerciseId] })
  const perfs = toPerformances(inputs, user.unit)
  const key = perfs.at(-1)?.equipmentKey ?? 'default'
  const same = comparable(perfs, exerciseId, key)
  const trend = detectTrend(same)
  const fmtSets = (p: Performance) => {
    const allSame = p.sets.every(s => s.weight === p.sets[0].weight)
    return allSame ? `${p.sets[0].weight} × ${p.sets.map(s => s.reps).join('/')}` : p.sets.map(s => `${s.weight}×${s.reps}`).join(', ')
  }
  return {
    equipmentKey: key,
    otherConfigurations: Array.from(new Set(perfs.map(p => p.equipmentKey))).filter(k => k !== key),
    trend: { ...trend, label: TREND_LABEL[trend.status] },
    points: same.map((p): SeriesPoint => ({
      date: p.date, sessionId: p.sessionId, workingWeight: p.workingWeight, bestE1rm: p.bestE1rm, score: p.score,
      volume: p.volume, totalReps: p.totalReps, sets: fmtSets(p), equipmentKey: p.equipmentKey,
    })),
    prs: detectPRs(perfs).filter(p => p.exerciseId === exerciseId),
  }
}

/** Latest weight + trend for every priority exercise (dashboard & progress index). */
export async function prioritySummaries(user: TrainingUser) {
  const exercises = (await exerciseMeta(user.id)).filter(e => e.isPriority)
  const perfs = toPerformances(await loadPerformanceInputs(user.id, { exerciseIds: exercises.map(e => e.id) }), user.unit)
  return exercises.map(e => {
    const mine = perfs.filter(p => p.exerciseId === e.id)
    const key = mine.at(-1)?.equipmentKey ?? 'default'
    const same = comparable(mine, e.id, key)
    const t = detectTrend(same)
    const last = same.at(-1)
    const first = same[0]
    return {
      ...e,
      // Last 12 comparable sessions — est. strength, or total reps for bodyweight lifts.
      spark: same.slice(-12).map(p => ({ date: p.date, value: Math.round((e.isBodyweight ? p.totalReps : p.bestE1rm) * 10) / 10 })),
      sessions: same.length,
      lastDate: last?.date ?? null,
      lastWeight: last?.workingWeight ?? null,
      lastReps: last?.sets.map(s => s.reps) ?? [],
      bestE1rm: same.length ? Math.max(...same.map(p => p.bestE1rm)) : null,
      changePct: first && last && same.length > 1 ? Math.round(((last.score - first.score) / first.score) * 1000) / 10 : null,
      trend: t.status,
      trendLabel: TREND_LABEL[t.status],
    }
  })
}

/** Working sets and main-session adherence for each of the last `n` weeks (oldest first). */
export async function weeklyTotals(user: TrainingUser, n = 12) {
  const today = todayIn(user.timezone)
  const first = addDays(weekStart(today), -7 * (n - 1))
  const end = addDays(weekStart(today), 6)
  const [perfs, sessions, planned, rests] = await Promise.all([
    loadPerformanceInputs(user.id, { since: first }).then(i => toPerformances(i, user.unit)),
    sessionsBetween(user.id, first, end),
    plannedRequiredPerWeek(user.id),
    restDaysBetween(user.id, first, end),
  ])
  const out: { start: string; sets: number; completedRequired: number; planned: number; current: boolean }[] = []
  for (let w = first; w <= end; w = addDays(w, 7)) {
    const wEnd = addDays(w, 6)
    const wp = perfs.filter(p => p.date >= w && p.date <= wEnd)
    const adh = adherence(sessions.filter(s => s.date >= w && s.date <= wEnd), wp, planned, rests.filter(r => r.date >= w && r.date <= wEnd).length)
    out.push({ start: w, sets: wp.reduce((a, p) => a + p.sets.length, 0), completedRequired: adh.completedRequired, planned: adh.planned, current: w === weekStart(today) })
  }
  return out
}

// ── Dashboard ───────────────────────────────────────────────────────────────

export interface UpcomingRec {
  exerciseId: string
  name: string
  isBodyweight: boolean
  target: string
  rec: Recommendation
}

async function recommendationsFor(user: TrainingUser, template: TemplateRow, today: string, dayMode: DayMode = 'normal'): Promise<UpcomingRec[]> {
  const slots = template.exercises.filter(s => !s.is_optional)
  if (!slots.length) return []
  const all = await listExercises(user.id, true)
  const inputs = await loadPerformanceInputs(user.id, { exerciseIds: slots.map(s => s.exercise_id) })
  const recovery = await latestRecovery(user.id, addDays(today, -3))
  return slots.flatMap(s => {
    const exercise = all.find(e => e.id === s.exercise_id)
    if (!exercise) return []
    const { rec } = buildRecommendation({
      exercise, unit: user.unit, recovery, dayMode,
      inputs: inputs.filter(i => i.exerciseId === exercise.id),
      target: { sets: s.target_sets, repMin: s.rep_min, repMax: s.rep_max, priority: s.priority, restSeconds: s.rest_seconds_max },
    })
    return [{ exerciseId: exercise.id, name: exercise.name, isBodyweight: exercise.is_bodyweight, target: `${s.target_sets} × ${s.rep_min}–${s.rep_max}`, rec }]
  })
}

export async function dashboardData(user: TrainingUser) {
  const today = todayIn(user.timezone)
  const program = await getActiveProgram(user.id)
  const templates = program ? await getTemplates(program.id) : []
  const wStart = weekStart(today)
  const weekSessions = await sessionsBetween(user.id, wStart, addDays(wStart, 6))
  const doneThisWeek = new Set(weekSessions.filter(s => s.templateId).map(s => s.templateId!))
  const todays = todaysWorkout(templates, today, doneThisWeek)
  const doneToday = weekSessions.find(s => s.date === today && s.status === 'completed' && (!todays || s.templateId === todays.template.id))
  const next = nextWorkout(templates, today)
  const inProgress = (await listSessions(user.id, { status: 'in_progress', limit: 1 }))[0] ?? null
  const recent = (await listSessions(user.id, { status: 'completed', limit: 5 }))
  const focusTemplate = todays && !doneToday ? todays.template : next?.template ?? null
  const readiness = await readinessFor(user.id, today)
  const restDays = await restDaysBetween(user.id, wStart, addDays(wStart, 6))
  // Today's targets reflect today's mode; a preview of a later session uses normal progression.
  const focusIsToday = Boolean(todays && !doneToday && focusTemplate === todays.template)
  const recs = focusTemplate ? await recommendationsFor(user, focusTemplate, today, focusIsToday ? readiness.mode : 'normal') : []

  // A required session missed earlier this week (rested or not) can be made up on a day
  // with nothing required scheduled — e.g. legs moved from a Tuesday rest day to Friday.
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const todayIsRequired = Boolean(todays?.template.isRequired)
  const makeUp = !todayIsRequired && !readiness.restDay && !inProgress
    ? templates.filter(t => t.isRequired && t.dayOfWeek !== null && t.dayOfWeek < dow && !doneThisWeek.has(t.id)
        && !t.altDays.some(a => a >= dow)).map(t => ({ id: t.id, name: t.name }))
    : []

  const allPerfs = toPerformances(await loadPerformanceInputs(user.id, { since: addDays(today, -180) }), user.unit)
  const meta = new Map((await exerciseMeta(user.id)).map(e => [e.id, e]))
  const recentPRs = detectPRs(allPerfs)
    .filter(p => p.date >= addDays(today, -14) && p.kind !== 'e1rm')
    .slice(0, 5)
    .map(p => ({ ...p, name: meta.get(p.exerciseId)?.name ?? 'Exercise', isBodyweight: meta.get(p.exerciseId)?.isBodyweight ?? false }))

  const [todayRecovery] = await query('SELECT 1 FROM training_recovery_logs WHERE user_id = $1 AND log_date = $2', [user.id, today])
  const recovery = await latestRecovery(user.id, addDays(today, -2))
  const reminders: string[] = []
  if (doneToday && !todayRecovery) reminders.push('Log a quick recovery check-in for today.')
  if (recovery?.sleep === 'poor') reminders.push('Recent sleep was poor — prioritise it tonight.')
  if (recovery?.soreness === 'high') reminders.push('Soreness was high — a longer warm-up and the cooldown will help.')
  if (recovery?.painNote) reminders.push('You logged a pain note recently — don\'t train through pain; substitute if needed.')

  return {
    today,
    program,
    week: program?.started_on && program.started_on <= today ? Math.floor(daysBetween(program.started_on, today) / 7) + 1 : null,
    startsOn: program?.started_on && program.started_on > today ? program.started_on : null,
    daysUntilStart: program?.started_on && program.started_on > today ? daysBetween(today, program.started_on) : null,
    weekCompleted: weekSessions.filter(s => s.status === 'completed' && s.isRequired).length,
    // Rest days with a reason excuse a required session: they never read as missed work.
    plannedPerWeek: Math.max(
      Math.min(templates.filter(t => t.isRequired).length, weekSessions.filter(s => s.status === 'completed' && s.isRequired).length),
      templates.filter(t => t.isRequired).length - restDays.length),
    weekRested: restDays.map(r => ({ ...r, label: REST_REASON_LABEL[r.reason] })),
    readiness,
    makeUp,
    todays: todays ? { template: todays.template, isAlternate: todays.isAlternate, done: Boolean(doneToday) } : null,
    next: next ? { template: next.template, date: next.date } : null,
    focusTemplate,
    inProgress,
    recent,
    recs,
    recentPRs,
    priority: await prioritySummaries(user),
    reminders,
  }
}
