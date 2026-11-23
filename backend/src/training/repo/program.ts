import { query, type Queryable } from '../db'
import type { ScheduleTemplate } from '../schedule'

export interface ExerciseRow {
  id: string
  slug: string
  name: string
  muscle_group: string
  secondary_muscles: string[]
  equipment: string
  equipment_key: string
  is_bodyweight: boolean
  measure: 'reps' | 'seconds'
  per_side: boolean
  instructions: string | null
  bracing_cues: string | null
  notes: string | null
  is_priority: boolean
  archived: boolean
  policy: 'double' | 'reps_only' | 'manual'
  increment_lb: number
  increment_kg: number
  max_increase_pct: number
}

export interface TemplateExerciseRow {
  id: string
  template_id: string
  exercise_id: string
  sort_order: number
  target_sets: number
  rep_min: number
  rep_max: number
  rest_seconds_min: number
  rest_seconds_max: number
  priority: 'primary' | 'secondary' | 'accessory'
  is_optional: boolean
  superset_group: string | null
  notes: string | null
  exercise_name: string
}

export interface TemplateRow extends ScheduleTemplate {
  programId: string
  targetMinutes: number | null
  warmupNotes: string | null
  cooldownNotes: string | null
  notes: string | null
  sortOrder: number
  exercises: TemplateExerciseRow[]
}

export interface ProgramRow {
  id: string
  name: string
  description: string | null
  version: number
  is_active: boolean
  started_on: string | null
  ended_on: string | null
  guidelines: string | null
  created_at: string
}

export const EXERCISE_SELECT = `
  e.id, e.slug, e.name, e.muscle_group, e.secondary_muscles, e.equipment, e.equipment_key, e.is_bodyweight,
  e.measure, e.per_side, e.instructions, e.bracing_cues, e.notes, e.is_priority, e.archived,
  COALESCE(pc.policy, 'double') AS policy,
  COALESCE(pc.increment_lb, 5) AS increment_lb,
  COALESCE(pc.increment_kg, 2.5) AS increment_kg,
  COALESCE(pc.max_increase_pct, 10) AS max_increase_pct`

export async function listExercises(userId: string, includeArchived = false): Promise<ExerciseRow[]> {
  return query<ExerciseRow>(
    `SELECT ${EXERCISE_SELECT} FROM training_exercises e
     LEFT JOIN training_progression_configs pc ON pc.exercise_id = e.id
     WHERE e.user_id = $1 ${includeArchived ? '' : 'AND NOT e.archived'}
     ORDER BY e.name`,
    [userId],
  )
}

export async function getExercise(userId: string, id: string, db?: Queryable): Promise<ExerciseRow | null> {
  const sql = `SELECT ${EXERCISE_SELECT} FROM training_exercises e
     LEFT JOIN training_progression_configs pc ON pc.exercise_id = e.id
     WHERE e.user_id = $1 AND e.id = $2`
  const rows = db ? (await db.query(sql, [userId, id])).rows : await query(sql, [userId, id])
  return (rows[0] as ExerciseRow) ?? null
}

export async function getActiveProgram(userId: string): Promise<ProgramRow | null> {
  const rows = await query<ProgramRow>(
    'SELECT * FROM training_programs WHERE user_id = $1 AND is_active LIMIT 1',
    [userId],
  )
  return rows[0] ?? null
}

export async function listPrograms(userId: string): Promise<ProgramRow[]> {
  return query<ProgramRow>('SELECT * FROM training_programs WHERE user_id = $1 ORDER BY created_at DESC', [userId])
}

export async function getTemplates(programId: string, includeArchived = false): Promise<TemplateRow[]> {
  const tpls = await query<{
    id: string; program_id: string; name: string; day_of_week: number | null; alt_days: number[]; kind: TemplateRow['kind'];
    is_required: boolean; target_minutes: number | null; warmup_notes: string | null; cooldown_notes: string | null;
    notes: string | null; sort_order: number
  }>(
    `SELECT * FROM training_workout_templates WHERE program_id = $1 ${includeArchived ? '' : 'AND NOT archived'}
     ORDER BY COALESCE(day_of_week, 99), sort_order`,
    [programId],
  )
  if (tpls.length === 0) return []
  const exercises = await query<TemplateExerciseRow>(
    `SELECT te.*, e.name AS exercise_name FROM training_template_exercises te
     JOIN training_exercises e ON e.id = te.exercise_id
     WHERE te.template_id = ANY($1) ORDER BY te.sort_order, te.created_at`,
    [tpls.map(t => t.id)],
  )
  return tpls.map(t => ({
    id: t.id,
    programId: t.program_id,
    name: t.name,
    dayOfWeek: t.day_of_week,
    altDays: t.alt_days ?? [],
    kind: t.kind,
    isRequired: t.is_required,
    targetMinutes: t.target_minutes,
    warmupNotes: t.warmup_notes,
    cooldownNotes: t.cooldown_notes,
    notes: t.notes,
    sortOrder: t.sort_order,
    exercises: exercises.filter(e => e.template_id === t.id),
  }))
}

/** Ownership check for a template (via its program). */
export async function getOwnedTemplate(userId: string, templateId: string): Promise<TemplateRow | null> {
  const rows = await query<{ program_id: string }>(
    `SELECT t.program_id FROM training_workout_templates t JOIN training_programs p ON p.id = t.program_id
     WHERE t.id = $1 AND p.user_id = $2`,
    [templateId, userId],
  )
  if (!rows[0]) return null
  const all = await getTemplates(rows[0].program_id, true)
  return all.find(t => t.id === templateId) ?? null
}
