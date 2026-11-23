// Program editor mutations. Every function verifies ownership through the program/user
// chain. Logged sessions snapshot their planned values, so none of these edits rewrite history.
import { query, withTransaction } from '../db'
import { NotFoundError } from '../errors'
import { todayIn } from '../dates'
import type { TrainingUser } from '../user'
import {
  bool, date, has, num, oneOf, optNum, optStr, str, uuid, ValidationError,
} from '../validate'

type Body = Record<string, unknown>

const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'] as const
const PRIORITY = ['primary', 'secondary', 'accessory'] as const
const KIND = ['lifting', 'recovery', 'optional'] as const

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'exercise'
}

/** Build "col = $n" fragments for the keys present in the body. */
function patch(body: Body, fields: Record<string, [string, (v: unknown) => unknown]>, startAt = 1) {
  const sets: string[] = []
  const vals: unknown[] = []
  for (const [key, [col, parse]] of Object.entries(fields)) {
    if (!has(body, key)) continue
    vals.push(parse(body[key]))
    sets.push(`${col} = $${startAt + vals.length}`)
  }
  return { sets, vals }
}

// ── Exercises ───────────────────────────────────────────────────────────────

const EXERCISE_FIELDS: Record<string, [string, (v: unknown) => unknown]> = {
  name: ['name', v => str(v, 'name', { min: 1, max: 120 })],
  muscleGroup: ['muscle_group', v => str(v, 'muscleGroup', { min: 1, max: 60 }).toLowerCase()],
  equipment: ['equipment', v => oneOf(v, 'equipment', EQUIPMENT)],
  equipmentKey: ['equipment_key', v => str(v, 'equipmentKey', { min: 1, max: 60 })],
  isBodyweight: ['is_bodyweight', v => bool(v, 'isBodyweight')],
  measure: ['measure', v => oneOf(v, 'measure', ['reps', 'seconds'] as const)],
  perSide: ['per_side', v => bool(v, 'perSide')],
  instructions: ['instructions', v => optStr(v, 'instructions', { max: 4000 })],
  cues: ['bracing_cues', v => optStr(v, 'cues', { max: 4000 })],
  notes: ['notes', v => optStr(v, 'notes', { max: 4000 })],
  isPriority: ['is_priority', v => bool(v, 'isPriority')],
  archived: ['archived', v => bool(v, 'archived')],
}

const PROGRESSION_FIELDS: Record<string, [string, (v: unknown) => unknown]> = {
  policy: ['policy', v => oneOf(v, 'policy', ['double', 'reps_only', 'manual'] as const)],
  incrementLb: ['increment_lb', v => num(v, 'incrementLb', { min: 0.5, max: 100 })],
  incrementKg: ['increment_kg', v => num(v, 'incrementKg', { min: 0.25, max: 50 })],
  maxIncreasePct: ['max_increase_pct', v => num(v, 'maxIncreasePct', { min: 1, max: 25 })],
}

export async function createExercise(user: TrainingUser, b: Body): Promise<string> {
  const name = str(b.name, 'name', { min: 1, max: 120 })
  const base = slugify(name)
  return withTransaction(async db => {
    const { rows: taken } = await db.query('SELECT slug FROM training_exercises WHERE user_id = $1 AND slug LIKE $2', [user.id, `${base}%`])
    let slug = base
    for (let i = 2; taken.some(t => t.slug === slug); i++) slug = `${base}-${i}`
    const { rows: [row] } = await db.query(
      `INSERT INTO training_exercises (user_id, slug, name, muscle_group, equipment, is_bodyweight, measure, per_side, instructions, bracing_cues, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [user.id, slug, name, str(b.muscleGroup ?? 'other', 'muscleGroup', { min: 1, max: 60 }).toLowerCase(),
        oneOf(b.equipment ?? 'other', 'equipment', EQUIPMENT), bool(b.isBodyweight ?? false, 'isBodyweight'),
        oneOf(b.measure ?? 'reps', 'measure', ['reps', 'seconds'] as const), bool(b.perSide ?? false, 'perSide'),
        optStr(b.instructions, 'instructions', { max: 4000 }), optStr(b.cues, 'cues', { max: 4000 }), optStr(b.notes, 'notes', { max: 4000 })],
    )
    await db.query(
      `INSERT INTO training_progression_configs (exercise_id, policy, increment_lb, increment_kg) VALUES ($1,$2,$3,$4)`,
      [row.id, oneOf(b.policy ?? 'double', 'policy', ['double', 'reps_only', 'manual'] as const),
        num(b.incrementLb ?? 5, 'incrementLb', { min: 0.5, max: 100 }), num(b.incrementKg ?? 2.5, 'incrementKg', { min: 0.25, max: 50 })],
    )
    return row.id as string
  })
}

export async function updateExercise(user: TrainingUser, id: string, b: Body): Promise<void> {
  const owned = await query('SELECT 1 FROM training_exercises WHERE id = $1 AND user_id = $2', [id, user.id])
  if (!owned.length) throw new NotFoundError()
  const ex = patch(b, EXERCISE_FIELDS, 1)
  const pc = patch(b, PROGRESSION_FIELDS, 1)
  await withTransaction(async db => {
    if (ex.sets.length) await db.query(`UPDATE training_exercises SET ${ex.sets.join(', ')}, updated_at = NOW() WHERE id = $1`, [id, ...ex.vals])
    if (pc.sets.length) {
      await db.query('INSERT INTO training_progression_configs (exercise_id) VALUES ($1) ON CONFLICT DO NOTHING', [id])
      await db.query(`UPDATE training_progression_configs SET ${pc.sets.join(', ')}, updated_at = NOW() WHERE exercise_id = $1`, [id, ...pc.vals])
    }
    if (has(b, 'substituteIds')) {
      if (!Array.isArray(b.substituteIds)) throw new ValidationError('substituteIds must be an array')
      const subs = b.substituteIds.map((s, i) => uuid(s, `substituteIds[${i}]`)).filter(s => s !== id)
      const { rows } = await db.query('SELECT id FROM training_exercises WHERE user_id = $1 AND id = ANY($2)', [user.id, subs])
      if (rows.length !== subs.length) throw new NotFoundError('Substitute not found')
      await db.query('DELETE FROM training_exercise_substitutions WHERE exercise_id = $1', [id])
      for (const s of subs) {
        await db.query('INSERT INTO training_exercise_substitutions (exercise_id, substitute_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, s])
      }
    }
  })
}

// ── Templates ───────────────────────────────────────────────────────────────

async function ownedProgram(user: TrainingUser, programId: string) {
  const rows = await query('SELECT id FROM training_programs WHERE id = $1 AND user_id = $2', [programId, user.id])
  if (!rows.length) throw new NotFoundError('Program not found')
}

async function ownedTemplateProgram(user: TrainingUser, templateId: string): Promise<string> {
  const rows = await query<{ program_id: string }>(
    `SELECT t.program_id FROM training_workout_templates t JOIN training_programs p ON p.id = t.program_id
     WHERE t.id = $1 AND p.user_id = $2`, [templateId, user.id])
  if (!rows.length) throw new NotFoundError('Workout not found')
  return rows[0].program_id
}

const day = (v: unknown, f: string) => optNum(v, f, { min: 0, max: 6, integer: true })

const TEMPLATE_FIELDS: Record<string, [string, (v: unknown) => unknown]> = {
  name: ['name', v => str(v, 'name', { min: 1, max: 120 })],
  dayOfWeek: ['day_of_week', v => day(v, 'dayOfWeek')],
  altDays: ['alt_days', v => {
    if (!Array.isArray(v)) throw new ValidationError('altDays must be an array')
    return v.map((d, i) => day(d, `altDays[${i}]`))
  }],
  kind: ['kind', v => oneOf(v, 'kind', KIND)],
  isRequired: ['is_required', v => bool(v, 'isRequired')],
  targetMinutes: ['target_minutes', v => optNum(v, 'targetMinutes', { min: 5, max: 240, integer: true })],
  warmupNotes: ['warmup_notes', v => optStr(v, 'warmupNotes', { max: 2000 })],
  cooldownNotes: ['cooldown_notes', v => optStr(v, 'cooldownNotes', { max: 2000 })],
  notes: ['notes', v => optStr(v, 'notes', { max: 2000 })],
  archived: ['archived', v => bool(v, 'archived')],
}

export async function createTemplate(user: TrainingUser, b: Body): Promise<string> {
  const programId = uuid(b.programId, 'programId')
  await ownedProgram(user, programId)
  const [row] = await query<{ id: string }>(
    `INSERT INTO training_workout_templates (program_id, name, day_of_week, kind, is_required, sort_order)
     VALUES ($1,$2,$3,$4,$5,(SELECT COALESCE(MAX(sort_order), -1) + 1 FROM training_workout_templates WHERE program_id = $1))
     RETURNING id`,
    [programId, str(b.name, 'name', { min: 1, max: 120 }), day(b.dayOfWeek, 'dayOfWeek'),
      oneOf(b.kind ?? 'lifting', 'kind', KIND), bool(b.isRequired ?? true, 'isRequired')],
  )
  return row.id
}

export async function updateTemplate(user: TrainingUser, id: string, b: Body): Promise<void> {
  await ownedTemplateProgram(user, id)
  const t = patch(b, TEMPLATE_FIELDS, 1)
  await withTransaction(async db => {
    if (t.sets.length) await db.query(`UPDATE training_workout_templates SET ${t.sets.join(', ')}, updated_at = NOW() WHERE id = $1`, [id, ...t.vals])
    if (has(b, 'exerciseOrder')) {
      if (!Array.isArray(b.exerciseOrder)) throw new ValidationError('exerciseOrder must be an array')
      const order = b.exerciseOrder.map((x, i) => uuid(x, `exerciseOrder[${i}]`))
      for (const [i, teId] of order.entries()) {
        await db.query('UPDATE training_template_exercises SET sort_order = $3, updated_at = NOW() WHERE id = $1 AND template_id = $2', [teId, id, i])
      }
    }
  })
}

// ── Template exercises (slots) ──────────────────────────────────────────────

const SLOT_FIELDS: Record<string, [string, (v: unknown) => unknown]> = {
  exerciseId: ['exercise_id', v => uuid(v, 'exerciseId')],
  targetSets: ['target_sets', v => num(v, 'targetSets', { min: 1, max: 20, integer: true })],
  repMin: ['rep_min', v => num(v, 'repMin', { min: 1, max: 600, integer: true })],
  repMax: ['rep_max', v => num(v, 'repMax', { min: 1, max: 600, integer: true })],
  restSecondsMin: ['rest_seconds_min', v => num(v, 'restSecondsMin', { min: 0, max: 900, integer: true })],
  restSecondsMax: ['rest_seconds_max', v => num(v, 'restSecondsMax', { min: 0, max: 900, integer: true })],
  priority: ['priority', v => oneOf(v, 'priority', PRIORITY)],
  isOptional: ['is_optional', v => bool(v, 'isOptional')],
  supersetGroup: ['superset_group', v => optStr(v, 'supersetGroup', { max: 8 })],
  notes: ['notes', v => optStr(v, 'notes', { max: 2000 })],
}

async function assertExerciseOwned(user: TrainingUser, exerciseId: string) {
  const rows = await query('SELECT 1 FROM training_exercises WHERE id = $1 AND user_id = $2', [exerciseId, user.id])
  if (!rows.length) throw new NotFoundError('Exercise not found')
}

export async function createSlot(user: TrainingUser, b: Body): Promise<string> {
  const templateId = uuid(b.templateId, 'templateId')
  await ownedTemplateProgram(user, templateId)
  const exerciseId = uuid(b.exerciseId, 'exerciseId')
  await assertExerciseOwned(user, exerciseId)
  const repMin = num(b.repMin ?? 8, 'repMin', { min: 1, max: 600, integer: true })
  const repMax = num(b.repMax ?? 12, 'repMax', { min: repMin, max: 600, integer: true })
  const restMin = num(b.restSecondsMin ?? 90, 'restSecondsMin', { min: 0, max: 900, integer: true })
  const restMax = num(b.restSecondsMax ?? restMin, 'restSecondsMax', { min: restMin, max: 900, integer: true })
  const [row] = await query<{ id: string }>(
    `INSERT INTO training_template_exercises
       (template_id, exercise_id, sort_order, target_sets, rep_min, rep_max, rest_seconds_min, rest_seconds_max, priority, is_optional)
     VALUES ($1,$2,(SELECT COALESCE(MAX(sort_order), -1) + 1 FROM training_template_exercises WHERE template_id = $1),$3,$4,$5,$6,$7,$8,$9)
     RETURNING id`,
    [templateId, exerciseId, num(b.targetSets ?? 3, 'targetSets', { min: 1, max: 20, integer: true }), repMin, repMax, restMin, restMax,
      oneOf(b.priority ?? 'accessory', 'priority', PRIORITY), bool(b.isOptional ?? false, 'isOptional')],
  )
  return row.id
}

async function ownedSlot(user: TrainingUser, id: string) {
  const rows = await query(
    `SELECT 1 FROM training_template_exercises te JOIN training_workout_templates t ON t.id = te.template_id
     JOIN training_programs p ON p.id = t.program_id WHERE te.id = $1 AND p.user_id = $2`, [id, user.id])
  if (!rows.length) throw new NotFoundError()
}

export async function updateSlot(user: TrainingUser, id: string, b: Body): Promise<void> {
  await ownedSlot(user, id)
  if (has(b, 'exerciseId')) await assertExerciseOwned(user, uuid(b.exerciseId, 'exerciseId'))
  const s = patch(b, SLOT_FIELDS, 1)
  if (!s.sets.length) return
  try {
    await query(`UPDATE training_template_exercises SET ${s.sets.join(', ')}, updated_at = NOW() WHERE id = $1`, [id, ...s.vals])
  } catch (err) {
    if ((err as { code?: string }).code === '23514') throw new ValidationError('Max must be at least min (reps and rest)')
    throw err
  }
}

export async function deleteSlot(user: TrainingUser, id: string): Promise<void> {
  await ownedSlot(user, id)
  await query('DELETE FROM training_template_exercises WHERE id = $1', [id])
}

// ── Programs / training blocks ──────────────────────────────────────────────

/**
 * Start a new training block: deep-copy the source program's templates and slots into a
 * new version, activate it and close the old one. All history stays attached to the old block.
 */
export async function cloneProgram(user: TrainingUser, b: Body): Promise<string> {
  const sourceId = uuid(b.sourceId, 'sourceId')
  const today = todayIn(user.timezone)
  return withTransaction(async db => {
    const { rows: [src] } = await db.query('SELECT * FROM training_programs WHERE id = $1 AND user_id = $2', [sourceId, user.id])
    if (!src) throw new NotFoundError('Program not found')
    const name = b.name ? str(b.name, 'name', { min: 1, max: 120 }) : `${src.name.replace(/ — Block \d+$/, '')} — Block ${src.version + 1}`
    await db.query('UPDATE training_programs SET is_active = FALSE, ended_on = COALESCE(ended_on, $2), updated_at = NOW() WHERE user_id = $1 AND is_active', [user.id, today])
    const { rows: [p] } = await db.query(
      `INSERT INTO training_programs (user_id, name, description, version, parent_id, is_active, started_on, guidelines)
       VALUES ($1,$2,$3,$4,$5,TRUE,$6,$7) RETURNING id`,
      [user.id, name, src.description, src.version + 1, src.id, today, src.guidelines],
    )
    const { rows: tpls } = await db.query('SELECT * FROM training_workout_templates WHERE program_id = $1 AND NOT archived', [src.id])
    for (const t of tpls) {
      const { rows: [nt] } = await db.query(
        `INSERT INTO training_workout_templates (program_id, name, day_of_week, alt_days, kind, is_required, target_minutes,
           warmup_notes, cooldown_notes, notes, sort_order)
         SELECT $2, name, day_of_week, alt_days, kind, is_required, target_minutes, warmup_notes, cooldown_notes, notes, sort_order
         FROM training_workout_templates WHERE id = $1 RETURNING id`, [t.id, p.id])
      await db.query(
        `INSERT INTO training_template_exercises (template_id, exercise_id, sort_order, target_sets, rep_min, rep_max,
           rest_seconds_min, rest_seconds_max, priority, is_optional, superset_group, notes)
         SELECT $2, exercise_id, sort_order, target_sets, rep_min, rep_max, rest_seconds_min, rest_seconds_max, priority,
           is_optional, superset_group, notes
         FROM training_template_exercises WHERE template_id = $1`, [t.id, nt.id])
    }
    return p.id as string
  })
}

export async function updateProgram(user: TrainingUser, id: string, b: Body): Promise<void> {
  await ownedProgram(user, id)
  const fields = patch(b, {
    name: ['name', v => str(v, 'name', { min: 1, max: 120 })],
    description: ['description', v => optStr(v, 'description', { max: 2000 })],
    guidelines: ['guidelines', v => optStr(v, 'guidelines', { max: 8000 })],
    startedOn: ['started_on', v => date(v, 'startedOn')],
  }, 1)
  await withTransaction(async db => {
    if (fields.sets.length) await db.query(`UPDATE training_programs SET ${fields.sets.join(', ')}, updated_at = NOW() WHERE id = $1`, [id, ...fields.vals])
    if (b.activate === true) {
      await db.query('UPDATE training_programs SET is_active = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_active AND id <> $2', [user.id, id])
      await db.query('UPDATE training_programs SET is_active = TRUE, ended_on = NULL, updated_at = NOW() WHERE id = $1', [id])
    }
  })
}

