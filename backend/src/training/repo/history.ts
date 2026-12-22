import { query, type Queryable } from '../db'
import type { Unit } from '../units'
import {
  comparable, ENGINE_VERSION, explain, normalizePerformance, recommend,
  type DayMode, type LoggedSet, type Performance, type PerformanceInput, type Recommendation, type RecoveryContext, type Target,
} from '../progression'
import type { ExerciseRow } from './program'

interface PerfRow {
  session_exercise_id: string
  session_id: string
  session_date: string
  exercise_id: string
  equipment_key: string
  is_bodyweight: boolean
  planned_sets: number | null
  planned_rep_min: number | null
  planned_rep_max: number | null
  technique_ok: boolean | null
  pain_flag: boolean
  sets: LoggedSet[] | null
}

/**
 * Logged performances (any non-abandoned session — paused workouts still count) for the
 * given exercises, ascending by date. Optionally excludes one session (the one in progress).
 */
export async function loadPerformanceInputs(
  userId: string,
  opts: { exerciseIds?: string[]; excludeSessionId?: string | null; since?: string; until?: string } = {},
  db?: Queryable,
): Promise<PerformanceInput[]> {
  const params: unknown[] = [userId]
  const where: string[] = ['s.user_id = $1', "s.status <> 'abandoned'", 'NOT se.skipped']
  if (opts.exerciseIds) { params.push(opts.exerciseIds); where.push(`se.exercise_id = ANY($${params.length})`) }
  if (opts.excludeSessionId) { params.push(opts.excludeSessionId); where.push(`s.id <> $${params.length}`) }
  if (opts.since) { params.push(opts.since); where.push(`s.session_date >= $${params.length}`) }
  if (opts.until) { params.push(opts.until); where.push(`s.session_date <= $${params.length}`) }
  const sql = `
    SELECT se.id AS session_exercise_id, s.id AS session_id, s.session_date, se.exercise_id, se.equipment_key,
           e.is_bodyweight, se.planned_sets, se.planned_rep_min, se.planned_rep_max, se.technique_ok, se.pain_flag,
           (SELECT json_agg(json_build_object('kind', ts.kind, 'weight', ts.weight, 'unit', ts.unit, 'reps', ts.reps,
                    'rir', ts.rir, 'completed', ts.completed, 'skipped', ts.skipped) ORDER BY ts.set_index)
              FROM training_sets ts WHERE ts.session_exercise_id = se.id) AS sets
    FROM training_session_exercises se
    JOIN training_sessions s ON s.id = se.session_id
    JOIN training_exercises e ON e.id = se.exercise_id
    WHERE ${where.join(' AND ')}
    ORDER BY s.session_date, s.started_at, se.sort_order`
  const rows = db ? ((await db.query(sql, params)).rows as PerfRow[]) : await query<PerfRow>(sql, params)
  return rows.map(r => ({
    sessionId: r.session_id,
    date: r.session_date,
    exerciseId: r.exercise_id,
    equipmentKey: r.equipment_key,
    isBodyweight: r.is_bodyweight,
    plannedSets: r.planned_sets,
    repMin: r.planned_rep_min,
    repMax: r.planned_rep_max,
    techniqueOk: r.technique_ok,
    painFlag: r.pain_flag,
    sets: (r.sets ?? []).map(s => ({ ...s, weight: s.weight === null ? null : Number(s.weight), rir: s.rir === null ? null : Number(s.rir) })),
  }))
}

export function toPerformances(inputs: PerformanceInput[], unit: Unit): Performance[] {
  return inputs.map(i => normalizePerformance(i, unit)).filter((p): p is Performance => p !== null)
}

/** Merge multiple performances of one exercise in a single session (e.g. calves twice) — keep the first. */
function onePerSession(perfs: Performance[]): Performance[] {
  const seen = new Set<string>()
  return perfs.filter(p => (seen.has(p.sessionId) ? false : (seen.add(p.sessionId), true)))
}

export async function latestRecovery(userId: string, sinceDate: string, db?: Queryable): Promise<RecoveryContext | null> {
  const sql = `SELECT energy, sleep, soreness, pain_note FROM training_recovery_logs
               WHERE user_id = $1 AND log_date >= $2 ORDER BY log_date DESC LIMIT 1`
  const rows = db ? (await db.query(sql, [userId, sinceDate])).rows : await query(sql, [userId, sinceDate])
  const r = rows[0] as { energy: RecoveryContext['energy']; sleep: RecoveryContext['sleep']; soreness: RecoveryContext['soreness']; pain_note: string | null } | undefined
  return r ? { energy: r.energy, sleep: r.sleep, soreness: r.soreness, painNote: r.pain_note } : null
}

export interface RecommendationContext {
  exercise: ExerciseRow
  target: Target
  unit: Unit
  inputs: PerformanceInput[] // all inputs for this exercise (any equipment key)
  recovery: RecoveryContext | null
  dayMode?: DayMode
}

export function buildRecommendation(ctx: RecommendationContext): { rec: Recommendation; history: Performance[] } {
  const perfs = toPerformances(ctx.inputs, ctx.unit)
  const history = onePerSession(comparable(perfs, ctx.exercise.id, ctx.exercise.equipment_key))
  const decision = recommend({
    history,
    target: { ...ctx.target, measure: ctx.exercise.measure },
    dayMode: ctx.dayMode,
    config: {
      policy: ctx.exercise.policy,
      increment: ctx.unit === 'kg' ? Number(ctx.exercise.increment_kg) : Number(ctx.exercise.increment_lb),
      maxIncreasePct: Number(ctx.exercise.max_increase_pct),
    },
    isBodyweight: ctx.exercise.is_bodyweight,
    unit: ctx.unit,
    recovery: ctx.recovery,
  })
  return { rec: explain(decision, ctx.unit, ctx.exercise.is_bodyweight), history }
}

export async function saveRecommendation(
  db: Queryable, userId: string, exercise: ExerciseRow, rec: Recommendation, basedOnSessionId: string | null, unit: Unit,
): Promise<string> {
  const { rows } = await db.query(
    `INSERT INTO training_recommendations
       (user_id, exercise_id, equipment_key, based_on_session_id, action, trend, suggested_weight, unit, target_reps,
        summary, details, engine_version)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [userId, exercise.id, exercise.equipment_key, basedOnSessionId, rec.action, rec.trend.status, rec.suggestedWeight, unit,
      rec.targetReps, rec.summary, JSON.stringify({ explanation: rec.explanation, reasons: rec.reasons, review: rec.review, trend: rec.trend }),
      ENGINE_VERSION],
  )
  return rows[0].id
}
