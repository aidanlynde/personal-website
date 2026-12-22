import { query, withTransaction, type Queryable } from '../db'
import { addDays } from '../dates'
import type { Unit } from '../units'
import { ConflictError, NotFoundError } from '../errors'
import { ValidationError } from '../validate'
import type { TrainingUser } from '../user'
import { getExercise, getOwnedTemplate, type ExerciseRow } from './program'
import { buildRecommendation, latestRecovery, loadPerformanceInputs, saveRecommendation } from './history'
import { DAY_MODE_LABEL, type DayMode, type Recommendation } from '../progression'
import { readinessFor } from './readiness'

export interface SetDTO {
  id: string
  setIndex: number
  kind: 'warmup' | 'working'
  weight: number | null
  unit: Unit
  reps: number | null
  rir: number | null
  completed: boolean
  skipped: boolean
  clientUpdatedAt: string
}

export interface PreviousDTO {
  date: string
  sets: { weight: number | null; unit: Unit; reps: number | null }[]
}

export interface SessionExerciseDTO {
  id: string
  exerciseId: string
  name: string
  muscleGroup: string
  equipment: string
  isBodyweight: boolean
  measure: 'reps' | 'seconds'
  perSide: boolean
  instructions: string | null
  cues: string | null
  exerciseNotes: string | null
  plannedSets: number | null
  repMin: number | null
  repMax: number | null
  restSeconds: number | null
  priority: string
  isOptional: boolean
  supersetGroup: string | null
  suggestedWeight: number | null
  suggestedUnit: Unit | null
  /** Smallest load step for this exercise, in the session unit (drives the −/+ nudge). */
  increment: number
  recommendation: { summary: string; explanation: string[]; action: string; trend: string; targetReps: number[] } | null
  previous: PreviousDTO | null
  techniqueOk: boolean | null
  painFlag: boolean
  skipped: boolean
  notes: string | null
  substitutedFor: { id: string; name: string } | null
  substitutes: { id: string; name: string }[]
  sets: SetDTO[]
}

export interface SessionDTO {
  id: string
  name: string
  kind: string
  status: 'in_progress' | 'completed' | 'abandoned'
  sessionDate: string
  startedAt: string
  completedAt: string | null
  notes: string | null
  templateId: string | null
  warmupNotes: string | null
  cooldownNotes: string | null
  targetMinutes: number | null
  unit: Unit
  dayMode: DayMode
  dayModeLabel: string
  exercises: SessionExerciseDTO[]
}

// ── Start ───────────────────────────────────────────────────────────────────

interface PlannedExercise {
  exercise: ExerciseRow
  templateExerciseId: string | null
  sets: number
  repMin: number
  repMax: number
  restSeconds: number
  priority: 'primary' | 'secondary' | 'accessory'
  isOptional: boolean
  supersetGroup: string | null
}

async function insertSessionExercise(
  db: Queryable, user: TrainingUser, sessionId: string, seId: string, sortOrder: number, p: PlannedExercise,
  today: string, dayMode: DayMode, substitutedForId: string | null = null,
): Promise<void> {
  const inputs = await loadPerformanceInputs(user.id, { exerciseIds: [p.exercise.id], excludeSessionId: sessionId }, db)
  const recovery = await latestRecovery(user.id, addDays(today, -3), db)
  const { rec, history } = buildRecommendation({
    exercise: p.exercise,
    target: { sets: p.sets, repMin: p.repMin, repMax: p.repMax, priority: p.priority, restSeconds: p.restSeconds },
    unit: user.unit, inputs, recovery, dayMode,
  })
  const basedOn = history.length ? history[history.length - 1].sessionId : null
  const recId = await saveRecommendation(db, user.id, p.exercise, rec, basedOn, user.unit)
  const weight = rec.suggestedWeight ?? (p.exercise.is_bodyweight ? 0 : null)

  await db.query(
    `INSERT INTO training_session_exercises
       (id, session_id, exercise_id, template_exercise_id, substituted_for_id, equipment_key, sort_order, planned_sets,
        planned_rep_min, planned_rep_max, planned_rest_seconds, priority, is_optional, superset_group, suggested_weight,
        suggested_unit, recommendation_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    [seId, sessionId, p.exercise.id, p.templateExerciseId, substitutedForId, p.exercise.equipment_key, sortOrder, p.sets,
      p.repMin, p.repMax, p.restSeconds, p.priority, p.isOptional, p.supersetGroup, rec.suggestedWeight, user.unit, recId],
  )
  // Optional exercises start with no pre-filled sets; they're added when actually done.
  if (!p.isOptional) {
    for (let i = 0; i < p.sets; i++) {
      await db.query(
        `INSERT INTO training_sets (id, session_exercise_id, set_index, kind, weight, unit)
         VALUES (gen_random_uuid(), $1, $2, 'working', $3, $4)`,
        [seId, i, weight, user.unit],
      )
    }
  }
}

export async function startSession(
  user: TrainingUser, input: { id: string; templateId: string | null; date: string; dayMode?: DayMode | null },
): Promise<string> {
  const existing = await query<{ user_id: string }>('SELECT user_id FROM training_sessions WHERE id = $1', [input.id])
  if (existing[0]) {
    if (existing[0].user_id !== user.id) throw new NotFoundError()
    return input.id // idempotent retry
  }
  const template = input.templateId ? await getOwnedTemplate(user.id, input.templateId) : null
  if (input.templateId && !template) throw new NotFoundError('Template not found')

  // One workout in progress at a time. A second "Start" (stale screen, double tap, other
  // device) resumes the open one when it's the same workout; an empty open session is
  // discarded; otherwise the caller is told which session to resume or finish first.
  const open = await inProgressSession(user.id)
  if (open) {
    if (open.template_id === (template?.id ?? null)) return open.id
    if (open.logged_sets > 0) {
      throw new ConflictError(`“${open.name}” is still in progress — resume or finish it first.`, { inProgressId: open.id, inProgressName: open.name })
    }
    await query("UPDATE training_sessions SET status = 'abandoned', updated_at = NOW() WHERE id = $1", [open.id])
  }

  // Today's mode: an explicit pick, else whatever the readiness check-in resolves to.
  const dayMode = input.dayMode ?? (await readinessFor(user.id, input.date)).mode

  return withTransaction(async db => {
    await db.query(
      `INSERT INTO training_sessions (id, user_id, program_id, template_id, name, kind, is_required, session_date, day_mode)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [input.id, user.id, template?.programId ?? null, template?.id ?? null, template?.name ?? 'Freestyle workout',
        template?.kind ?? 'optional', template?.isRequired ?? false, input.date, dayMode],
    )
    for (const [i, te] of (template?.exercises ?? []).entries()) {
      const exercise = await getExercise(user.id, te.exercise_id, db)
      if (!exercise) continue
      const { rows: [{ id: seId }] } = await db.query('SELECT gen_random_uuid() AS id')
      await insertSessionExercise(db, user, input.id, seId, i, {
        exercise, templateExerciseId: te.id, sets: te.target_sets, repMin: te.rep_min, repMax: te.rep_max,
        restSeconds: te.rest_seconds_max, priority: te.priority, isOptional: te.is_optional, supersetGroup: te.superset_group,
      }, input.date, dayMode)
    }
    return input.id
  })
}

/** The user's open (in-progress) session, if any, with its count of completed working sets. */
export async function inProgressSession(userId: string, excludeId?: string) {
  const [row] = await query<{ id: string; name: string; template_id: string | null; logged_sets: number }>(
    `SELECT s.id, s.name, s.template_id,
            (SELECT COUNT(*)::int FROM training_sets ts JOIN training_session_exercises se ON se.id = ts.session_exercise_id
              WHERE se.session_id = s.id AND ts.completed) AS logged_sets
     FROM training_sessions s WHERE s.user_id = $1 AND s.status = 'in_progress' AND s.id <> COALESCE($2::uuid, '00000000-0000-0000-0000-000000000000')
     ORDER BY s.started_at DESC LIMIT 1`, [userId, excludeId ?? null])
  return row ?? null
}

// ── Ownership helpers ───────────────────────────────────────────────────────

export async function assertSessionOwner(userId: string, sessionId: string, db?: Queryable): Promise<{ session_date: string; status: string; day_mode: DayMode }> {
  const sql = "SELECT session_date, status, COALESCE(day_mode, 'normal') AS day_mode FROM training_sessions WHERE id = $1 AND user_id = $2"
  const rows = db ? (await db.query(sql, [sessionId, userId])).rows : await query(sql, [sessionId, userId])
  if (!rows[0]) throw new NotFoundError('Session not found')
  return rows[0] as { session_date: string; status: string; day_mode: DayMode }
}

export async function sessionExerciseOwner(userId: string, seId: string): Promise<{ session_id: string; exercise_id: string; session_date: string } | null> {
  const rows = await query<{ session_id: string; exercise_id: string; session_date: string }>(
    `SELECT se.session_id, se.exercise_id, s.session_date FROM training_session_exercises se
     JOIN training_sessions s ON s.id = se.session_id WHERE se.id = $1 AND s.user_id = $2`,
    [seId, userId],
  )
  return rows[0] ?? null
}

// ── Mutations ───────────────────────────────────────────────────────────────

export async function addSessionExercise(
  user: TrainingUser, sessionId: string, input: { id: string; exerciseId: string },
): Promise<void> {
  const session = await assertSessionOwner(user.id, sessionId)
  const dup = await query('SELECT 1 FROM training_session_exercises WHERE id = $1', [input.id])
  if (dup.length) return // idempotent
  const exercise = await getExercise(user.id, input.exerciseId)
  if (!exercise) throw new NotFoundError('Exercise not found')
  await withTransaction(async db => {
    const { rows: [{ n }] } = await db.query(
      'SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM training_session_exercises WHERE session_id = $1', [sessionId])
    // Reuse the most recent programmed targets for this exercise if any, else sensible defaults.
    const { rows: [last] } = await db.query(
      `SELECT target_sets, rep_min, rep_max, rest_seconds_max, priority FROM training_template_exercises
       WHERE exercise_id = $1 ORDER BY updated_at DESC LIMIT 1`, [exercise.id])
    await insertSessionExercise(db, user, sessionId, input.id, n, {
      exercise, templateExerciseId: null, sets: last?.target_sets ?? 3, repMin: last?.rep_min ?? 8, repMax: last?.rep_max ?? 12,
      restSeconds: last?.rest_seconds_max ?? 90, priority: last?.priority ?? 'accessory', isOptional: false, supersetGroup: null,
    }, session.session_date, session.day_mode)
  })
}

/**
 * Replace the exercise for a session slot. History stays with the exercise actually
 * performed; the original is remembered in substituted_for_id. Uncompleted sets are
 * re-seeded with the substitute's suggested load; completed sets are kept.
 */
export async function substituteExercise(user: TrainingUser, seId: string, newExerciseId: string): Promise<void> {
  const owner = await sessionExerciseOwner(user.id, seId)
  if (!owner) throw new NotFoundError()
  const exercise = await getExercise(user.id, newExerciseId)
  if (!exercise) throw new NotFoundError('Exercise not found')
  if (exercise.id === owner.exercise_id) return
  const { day_mode: dayMode } = await assertSessionOwner(user.id, owner.session_id)

  await withTransaction(async db => {
    const { rows: [se] } = await db.query(
      `SELECT planned_sets, planned_rep_min, planned_rep_max, planned_rest_seconds, priority, substituted_for_id, exercise_id
       FROM training_session_exercises WHERE id = $1`, [seId])
    const inputs = await loadPerformanceInputs(user.id, { exerciseIds: [exercise.id], excludeSessionId: owner.session_id }, db)
    const { rec, history } = buildRecommendation({
      exercise,
      target: { sets: se.planned_sets ?? 3, repMin: se.planned_rep_min ?? 8, repMax: se.planned_rep_max ?? 12,
        priority: se.priority, restSeconds: se.planned_rest_seconds },
      unit: user.unit, inputs, recovery: null, dayMode,
    })
    const recId = await saveRecommendation(db, user.id, exercise, rec, history.at(-1)?.sessionId ?? null, user.unit)
    const original = se.substituted_for_id ?? se.exercise_id
    await db.query(
      `UPDATE training_session_exercises SET exercise_id = $2, substituted_for_id = $3, equipment_key = $4,
         suggested_weight = $5, suggested_unit = $6, recommendation_id = $7, updated_at = NOW() WHERE id = $1`,
      [seId, exercise.id, original === exercise.id ? null : original, exercise.equipment_key, rec.suggestedWeight, user.unit, recId],
    )
    await db.query(
      `UPDATE training_sets SET weight = $2, unit = $3, updated_at = NOW()
       WHERE session_exercise_id = $1 AND NOT completed AND kind = 'working'`,
      [seId, rec.suggestedWeight ?? (exercise.is_bodyweight ? 0 : null), user.unit],
    )
  })
}

export interface SetInput {
  id: string
  sessionExerciseId: string
  setIndex: number
  kind: 'warmup' | 'working'
  weight: number | null
  unit: Unit
  reps: number | null
  rir: number | null
  completed: boolean
  skipped: boolean
  clientUpdatedAt: string
}

/**
 * Idempotent upsert keyed by the client-generated set id. Last write wins by
 * clientUpdatedAt, so a stale retry from the offline queue never overwrites a newer edit.
 */
export async function upsertSet(user: TrainingUser, s: SetInput): Promise<{ applied: boolean }> {
  const owner = await sessionExerciseOwner(user.id, s.sessionExerciseId)
  if (!owner) throw new NotFoundError('Exercise not found')
  const existing = await query<{ session_exercise_id: string }>('SELECT session_exercise_id FROM training_sets WHERE id = $1', [s.id])
  if (existing[0] && existing[0].session_exercise_id !== s.sessionExerciseId) throw new ValidationError('Set belongs to another exercise')

  const rows = await query(
    `INSERT INTO training_sets (id, session_exercise_id, set_index, kind, weight, unit, reps, rir, completed, skipped,
                                completed_at, client_updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $9 THEN NOW() END, $11)
     ON CONFLICT (id) DO UPDATE SET
       set_index = EXCLUDED.set_index, kind = EXCLUDED.kind, weight = EXCLUDED.weight, unit = EXCLUDED.unit,
       reps = EXCLUDED.reps, rir = EXCLUDED.rir, completed = EXCLUDED.completed, skipped = EXCLUDED.skipped,
       completed_at = CASE WHEN EXCLUDED.completed THEN COALESCE(training_sets.completed_at, NOW()) END,
       client_updated_at = EXCLUDED.client_updated_at, updated_at = NOW()
     WHERE training_sets.client_updated_at <= EXCLUDED.client_updated_at
     RETURNING id`,
    [s.id, s.sessionExerciseId, s.setIndex, s.kind, s.weight, s.unit, s.reps, s.rir, s.completed, s.skipped, s.clientUpdatedAt],
  )
  if (rows.length) await query('UPDATE training_sessions SET updated_at = NOW() WHERE id = $1', [owner.session_id])
  return { applied: rows.length > 0 }
}

export async function deleteSet(user: TrainingUser, setId: string): Promise<void> {
  await query(
    `DELETE FROM training_sets ts USING training_session_exercises se, training_sessions s
     WHERE ts.id = $1 AND se.id = ts.session_exercise_id AND s.id = se.session_id AND s.user_id = $2`,
    [setId, user.id],
  )
}

/**
 * Switch a workout's day mode mid-session. Exercises that haven't had a working set
 * checked off get fresh suggestions for the new mode (load + rep targets); anything
 * already started keeps what you're doing.
 */
export async function setSessionDayMode(user: TrainingUser, sessionId: string, dayMode: DayMode): Promise<void> {
  await assertSessionOwner(user.id, sessionId)
  await withTransaction(async db => {
    await db.query('UPDATE training_sessions SET day_mode = $2, updated_at = NOW() WHERE id = $1', [sessionId, dayMode])
    const { rows: ses } = await db.query(
      `SELECT se.id, se.exercise_id, se.planned_sets, se.planned_rep_min, se.planned_rep_max, se.planned_rest_seconds, se.priority
       FROM training_session_exercises se
       WHERE se.session_id = $1 AND NOT se.skipped
         AND NOT EXISTS (SELECT 1 FROM training_sets ts WHERE ts.session_exercise_id = se.id AND ts.kind = 'working' AND ts.completed)`,
      [sessionId])
    for (const se of ses) {
      const exercise = await getExercise(user.id, se.exercise_id, db)
      if (!exercise) continue
      const inputs = await loadPerformanceInputs(user.id, { exerciseIds: [exercise.id], excludeSessionId: sessionId }, db)
      const { rec, history } = buildRecommendation({
        exercise,
        target: { sets: se.planned_sets ?? 3, repMin: se.planned_rep_min ?? 8, repMax: se.planned_rep_max ?? 12,
          priority: se.priority, restSeconds: se.planned_rest_seconds },
        unit: user.unit, inputs, recovery: null, dayMode,
      })
      const recId = await saveRecommendation(db, user.id, exercise, rec, history.at(-1)?.sessionId ?? null, user.unit)
      await db.query(
        'UPDATE training_session_exercises SET suggested_weight = $2, suggested_unit = $3, recommendation_id = $4, updated_at = NOW() WHERE id = $1',
        [se.id, rec.suggestedWeight, user.unit, recId])
      if (rec.suggestedWeight !== null) {
        await db.query(
          `UPDATE training_sets SET weight = $2, unit = $3, client_updated_at = NOW(), updated_at = NOW()
           WHERE session_exercise_id = $1 AND kind = 'working' AND NOT completed`,
          [se.id, rec.suggestedWeight, user.unit])
      }
    }
  })
}

// ── Read ────────────────────────────────────────────────────────────────────

export async function getSessionDetail(user: TrainingUser, sessionId: string): Promise<SessionDTO | null> {
  const [s] = await query<{
    id: string; name: string; kind: string; status: SessionDTO['status']; session_date: string; started_at: Date;
    completed_at: Date | null; notes: string | null; template_id: string | null; warmup_notes: string | null;
    cooldown_notes: string | null; target_minutes: number | null; day_mode: DayMode | null
  }>(
    `SELECT s.*, t.warmup_notes, t.cooldown_notes, t.target_minutes FROM training_sessions s
     LEFT JOIN training_workout_templates t ON t.id = s.template_id
     WHERE s.id = $1 AND s.user_id = $2`,
    [sessionId, user.id],
  )
  if (!s) return null

  const exRows = await query<{
    id: string; exercise_id: string; name: string; muscle_group: string; equipment: string; is_bodyweight: boolean;
    measure: 'reps' | 'seconds'; per_side: boolean; instructions: string | null; bracing_cues: string | null;
    exercise_notes: string | null; planned_sets: number | null; planned_rep_min: number | null; planned_rep_max: number | null;
    planned_rest_seconds: number | null; priority: string; is_optional: boolean; superset_group: string | null;
    suggested_weight: number | null; suggested_unit: Unit | null; technique_ok: boolean | null; pain_flag: boolean;
    skipped: boolean; notes: string | null; equipment_key: string; substituted_for_id: string | null; sub_name: string | null;
    rec_summary: string | null; rec_details: { explanation: string[] } | null; rec_action: string | null; rec_trend: string | null;
    rec_target_reps: number[] | null; template_note: string | null; increment_lb: number | null; increment_kg: number | null
  }>(
    `SELECT se.*, e.name, e.muscle_group, e.equipment, e.is_bodyweight, e.measure, e.per_side, e.instructions, e.bracing_cues,
            e.notes AS exercise_notes, orig.name AS sub_name, te.notes AS template_note,
            r.summary AS rec_summary, r.details AS rec_details, r.action AS rec_action, r.trend AS rec_trend,
            r.target_reps AS rec_target_reps, pc.increment_lb, pc.increment_kg
     FROM training_session_exercises se
     JOIN training_exercises e ON e.id = se.exercise_id
     LEFT JOIN training_progression_configs pc ON pc.exercise_id = se.exercise_id
     LEFT JOIN training_exercises orig ON orig.id = se.substituted_for_id
     LEFT JOIN training_template_exercises te ON te.id = se.template_exercise_id
     LEFT JOIN training_recommendations r ON r.id = se.recommendation_id
     WHERE se.session_id = $1 ORDER BY se.sort_order, se.created_at`,
    [sessionId],
  )
  const seIds = exRows.map(r => r.id)
  const setRows = seIds.length
    ? await query<{ id: string; session_exercise_id: string; set_index: number; kind: SetDTO['kind']; weight: number | null;
        unit: Unit; reps: number | null; rir: number | null; completed: boolean; skipped: boolean; client_updated_at: Date }>(
        'SELECT * FROM training_sets WHERE session_exercise_id = ANY($1) ORDER BY set_index, created_at', [seIds])
    : []

  // Previous comparable performance per exercise (same exercise + equipment key, other session).
  const exerciseIds = Array.from(new Set(exRows.map(r => r.exercise_id)))
  const prevRows = exerciseIds.length
    ? await query<{ exercise_id: string; equipment_key: string; session_date: string; sets: PreviousDTO['sets'] }>(
        `SELECT DISTINCT ON (se.exercise_id, se.equipment_key) se.exercise_id, se.equipment_key, s.session_date,
                (SELECT json_agg(json_build_object('weight', ts.weight, 'unit', ts.unit, 'reps', ts.reps) ORDER BY ts.set_index)
                   FROM training_sets ts WHERE ts.session_exercise_id = se.id AND ts.kind = 'working' AND ts.completed) AS sets
         FROM training_session_exercises se JOIN training_sessions s ON s.id = se.session_id
         WHERE s.user_id = $1 AND s.id <> $2 AND s.status <> 'abandoned' AND se.exercise_id = ANY($3)
           AND s.session_date <= $4
           AND EXISTS (SELECT 1 FROM training_sets ts WHERE ts.session_exercise_id = se.id AND ts.kind = 'working' AND ts.completed)
         ORDER BY se.exercise_id, se.equipment_key, s.session_date DESC, s.started_at DESC`,
        [user.id, sessionId, exerciseIds, s.session_date])
    : []
  const subRows = exerciseIds.length
    ? await query<{ exercise_id: string; id: string; name: string }>(
        `SELECT x.exercise_id, e.id, e.name FROM (
           SELECT exercise_id, substitute_id FROM training_exercise_substitutions WHERE exercise_id = ANY($1)
           UNION SELECT substitute_id, exercise_id FROM training_exercise_substitutions WHERE substitute_id = ANY($1)
         ) x JOIN training_exercises e ON e.id = x.substitute_id AND NOT e.archived ORDER BY e.name`,
        [exerciseIds])
    : []

  return {
    id: s.id,
    name: s.name,
    kind: s.kind,
    status: s.status,
    sessionDate: s.session_date,
    startedAt: new Date(s.started_at).toISOString(),
    completedAt: s.completed_at ? new Date(s.completed_at).toISOString() : null,
    notes: s.notes,
    templateId: s.template_id,
    warmupNotes: s.warmup_notes,
    cooldownNotes: s.cooldown_notes,
    targetMinutes: s.target_minutes,
    unit: user.unit,
    dayMode: s.day_mode ?? 'normal',
    dayModeLabel: DAY_MODE_LABEL[s.day_mode ?? 'normal'],
    exercises: exRows.map(r => {
      const prev = prevRows.find(p => p.exercise_id === r.exercise_id && p.equipment_key === r.equipment_key)
      return {
        id: r.id,
        exerciseId: r.exercise_id,
        name: r.name,
        muscleGroup: r.muscle_group,
        equipment: r.equipment,
        isBodyweight: r.is_bodyweight,
        measure: r.measure,
        perSide: r.per_side,
        instructions: r.instructions,
        cues: r.bracing_cues,
        exerciseNotes: [r.template_note, r.exercise_notes].filter(Boolean).join(' · ') || null,
        plannedSets: r.planned_sets,
        repMin: r.planned_rep_min,
        repMax: r.planned_rep_max,
        restSeconds: r.planned_rest_seconds,
        priority: r.priority,
        isOptional: r.is_optional,
        supersetGroup: r.superset_group,
        suggestedWeight: r.suggested_weight,
        suggestedUnit: r.suggested_unit,
        increment: Number(user.unit === 'kg' ? r.increment_kg ?? 2.5 : r.increment_lb ?? 5),
        recommendation: r.rec_summary
          ? { summary: r.rec_summary, explanation: r.rec_details?.explanation ?? [], action: r.rec_action!, trend: r.rec_trend!, targetReps: r.rec_target_reps ?? [] }
          : null,
        previous: prev ? { date: prev.session_date, sets: (prev.sets ?? []).map(x => ({ ...x, weight: x.weight === null ? null : Number(x.weight) })) } : null,
        techniqueOk: r.technique_ok,
        painFlag: r.pain_flag,
        skipped: r.skipped,
        notes: r.notes,
        substitutedFor: r.substituted_for_id ? { id: r.substituted_for_id, name: r.sub_name ?? '' } : null,
        substitutes: subRows.filter(x => x.exercise_id === r.exercise_id || x.exercise_id === r.substituted_for_id)
          .filter(x => x.id !== r.exercise_id)
          .filter((x, i, a) => a.findIndex(y => y.id === x.id) === i)
          .map(x => ({ id: x.id, name: x.name })),
        sets: setRows.filter(x => x.session_exercise_id === r.id).map(x => ({
          id: x.id, setIndex: x.set_index, kind: x.kind, weight: x.weight, unit: x.unit, reps: x.reps, rir: x.rir,
          completed: x.completed, skipped: x.skipped, clientUpdatedAt: new Date(x.client_updated_at).toISOString(),
        })),
      }
    }),
  }
}

export interface SessionSummary {
  id: string
  name: string
  status: SessionDTO['status']
  session_date: string
  kind: string
  is_required: boolean
  started_at: Date
  completed_at: Date | null
  working_sets: number
  exercises: number
}

export async function listSessions(userId: string, opts: { limit?: number; status?: string } = {}): Promise<SessionSummary[]> {
  const params: unknown[] = [userId, opts.limit ?? 50]
  let extra = "AND s.status <> 'abandoned'"
  if (opts.status) { params.push(opts.status); extra = `AND s.status = $${params.length}` }
  return query<SessionSummary>(
    `SELECT s.id, s.name, s.status, s.session_date, s.kind, s.is_required, s.started_at, s.completed_at,
            (SELECT COUNT(*)::int FROM training_sets ts JOIN training_session_exercises se ON se.id = ts.session_exercise_id
              WHERE se.session_id = s.id AND ts.kind = 'working' AND ts.completed) AS working_sets,
            (SELECT COUNT(*)::int FROM training_session_exercises se WHERE se.session_id = s.id AND NOT se.skipped) AS exercises
     FROM training_sessions s WHERE s.user_id = $1 ${extra}
     ORDER BY s.session_date DESC, s.started_at DESC LIMIT $2`,
    params,
  )
}

export type { Recommendation }
