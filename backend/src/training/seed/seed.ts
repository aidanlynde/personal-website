import type { PoolClient } from 'pg'
import { COOLDOWN_NOTES, EXERCISES, GUIDELINES, TEMPLATES, WARMUP_NOTES } from './chicago-program'

/**
 * Inserts the Chicago program for a user as editable records. Idempotent: skips if the
 * user already has a program. Pass a dedicated client (it manages its own transaction).
 */
export async function seedChicagoProgram(db: Pick<PoolClient, 'query'>, userId: string, startedOn: string): Promise<boolean> {
  const existing = await db.query('SELECT 1 FROM training_programs WHERE user_id = $1 LIMIT 1', [userId])
  if (existing.rowCount) return false

  await db.query('BEGIN')
  try {
    const ids = new Map<string, string>()
    for (const e of EXERCISES) {
      const { rows } = await db.query(
        `INSERT INTO training_exercises
           (user_id, slug, name, muscle_group, secondary_muscles, equipment, is_bodyweight, measure, per_side,
            instructions, bracing_cues, notes, is_priority)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (user_id, slug) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [userId, e.slug, e.name, e.muscle, e.secondary ?? [], e.equipment, e.bodyweight ?? false, e.measure ?? 'reps',
          e.perSide ?? false, e.instructions ?? null, e.cues ?? null, e.notes ?? null, e.priorityChart ?? false],
      )
      ids.set(e.slug, rows[0].id)
      await db.query(
        `INSERT INTO training_progression_configs (exercise_id, policy, increment_lb, increment_kg)
         VALUES ($1,$2,$3,$4) ON CONFLICT (exercise_id) DO NOTHING`,
        [rows[0].id, e.policy ?? 'double', e.incLb ?? 5, e.incKg ?? 2.5],
      )
    }
    for (const e of EXERCISES) {
      for (const sub of e.subs ?? []) {
        await db.query(
          `INSERT INTO training_exercise_substitutions (exercise_id, substitute_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
          [ids.get(e.slug), ids.get(sub)],
        )
      }
    }

    const { rows: [program] } = await db.query(
      `INSERT INTO training_programs (user_id, name, description, is_active, started_on, guidelines)
       VALUES ($1, 'Chicago Program', 'Train for strength. Program for hypertrophy. Recover consistently.', TRUE, $2, $3)
       RETURNING id`,
      [userId, startedOn, GUIDELINES],
    )

    for (const [i, t] of TEMPLATES.entries()) {
      const { rows: [tpl] } = await db.query(
        `INSERT INTO training_workout_templates
           (program_id, name, day_of_week, alt_days, kind, is_required, target_minutes, warmup_notes, cooldown_notes, notes, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [program.id, t.name, t.day, t.altDays ?? [], t.kind, t.required, t.minutes ?? null,
          t.kind === 'lifting' ? WARMUP_NOTES : null, t.kind === 'lifting' ? COOLDOWN_NOTES : null, t.notes ?? null, i],
      )
      for (const [j, s] of t.slots.entries()) {
        const exerciseId = ids.get(s.slug)
        if (!exerciseId) throw new Error(`Unknown exercise slug ${s.slug}`)
        await db.query(
          `INSERT INTO training_template_exercises
             (template_id, exercise_id, sort_order, target_sets, rep_min, rep_max, rest_seconds_min, rest_seconds_max,
              priority, is_optional, superset_group, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [tpl.id, exerciseId, j, s.sets, s.reps[0], s.reps[1], s.rest[0], s.rest[1], s.priority, s.optional ?? false,
            s.superset ?? null, s.notes ?? null],
        )
      }
    }
    await db.query('COMMIT')
    return true
  } catch (err) {
    await db.query('ROLLBACK')
    throw err
  }
}
