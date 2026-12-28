-- Program changes requested 2026-12-19. Data-only; runs once per database.
-- Fresh databases get the same result from seed/chicago-program.ts (this runs before the
-- first-run seed, when there are no users yet, so it is a no-op there).

-- 1) Tuesday (Legs + Ankles): Seated Calf Raise → Seated Leg Curl (too much calf load).
UPDATE training_template_exercises te
SET exercise_id = curl.id, target_sets = 3, rep_min = 10, rep_max = 15,
    rest_seconds_min = 60, rest_seconds_max = 90, priority = 'secondary', notes = NULL, updated_at = NOW()
FROM training_workout_templates t
JOIN training_programs p ON p.id = t.program_id
JOIN training_exercises calf ON calf.user_id = p.user_id AND calf.slug = 'seated-calf-raise'
JOIN training_exercises curl ON curl.user_id = p.user_id AND curl.slug = 'seated-leg-curl'
WHERE te.template_id = t.id AND te.exercise_id = calf.id AND t.day_of_week = 1 AND NOT t.archived;

-- 2) Wednesday becomes a real ~30 min core session: hanging leg raises + plank circuit.
INSERT INTO training_exercises (user_id, slug, name, muscle_group, equipment, is_bodyweight, measure, instructions, bracing_cues)
SELECT u.id, 'hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight', TRUE, 'reps',
  'Weight field = added load (dumbbell between the feet or ankle weights); 0 = bodyweight. Add load once every set reaches the top of the range.',
  'Dead hang, ribs down, curl the pelvis up — no swinging. Lower under control.'
FROM training_users u
ON CONFLICT (user_id, slug) DO NOTHING;

INSERT INTO training_exercises (user_id, slug, name, muscle_group, equipment, is_bodyweight, measure, instructions, bracing_cues)
SELECT u.id, 'plank-circuit', 'Plank Circuit (max time)', 'core', 'bodyweight', TRUE, 'seconds',
  'One continuous hold, as long as you can: front plank → when it fades, right side plank → left side plank → push-up (high) plank → back to front plank. Keep rotating until you drop. Log the TOTAL seconds for the round. Goal: beat the total.',
  'Straight line head to heels, glutes squeezed, no sagging hips. Switch positions instead of breaking form.'
FROM training_users u
ON CONFLICT (user_id, slug) DO NOTHING;

INSERT INTO training_progression_configs (exercise_id, policy, increment_lb, increment_kg)
SELECT e.id, CASE e.slug WHEN 'hanging-leg-raise' THEN 'double' ELSE 'reps_only' END, 5, 2.5
FROM training_exercises e WHERE e.slug IN ('hanging-leg-raise', 'plank-circuit')
ON CONFLICT (exercise_id) DO NOTHING;

-- Replace the old recovery slots (dead bug, bird dog, side plank, short-foot) on the
-- Wednesday recovery template. Logged history keeps its own snapshot (template link is SET NULL).
DELETE FROM training_template_exercises te
USING training_workout_templates t
WHERE te.template_id = t.id AND t.day_of_week = 2 AND t.kind = 'recovery' AND NOT t.archived;

INSERT INTO training_template_exercises
  (template_id, exercise_id, sort_order, target_sets, rep_min, rep_max, rest_seconds_min, rest_seconds_max, priority, notes)
SELECT t.id, e.id, x.sort_order, x.sets, x.rep_min, x.rep_max, x.rest_min, x.rest_max, 'secondary', x.notes
FROM training_workout_templates t
JOIN training_programs p ON p.id = t.program_id
JOIN (VALUES
  ('hanging-leg-raise', 0, 4, 8, 15, 90, 120, NULL),
  ('plank-circuit', 1, 2, 60, 1200, 180, 240, 'Seconds per round. Round 1 is the max attempt; round 2 builds volume.')
) AS x(slug, sort_order, sets, rep_min, rep_max, rest_min, rest_max, notes) ON TRUE
JOIN training_exercises e ON e.user_id = p.user_id AND e.slug = x.slug
WHERE t.day_of_week = 2 AND t.kind = 'recovery' AND NOT t.archived;

UPDATE training_workout_templates
SET name = 'Core', target_minutes = 30,
    notes = 'Core session (~25–30 min): hanging leg raises, then the plank circuit. Optional — skipping never counts against you.',
    warmup_notes = '3–5 min light cardio · dead hangs and cat-cow to warm up the trunk.',
    cooldown_notes = '5 min stretching (hip flexors, lats).',
    updated_at = NOW()
WHERE day_of_week = 2 AND kind = 'recovery' AND NOT archived;
