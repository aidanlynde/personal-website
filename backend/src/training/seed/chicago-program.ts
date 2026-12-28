// Initial seed for the "Chicago" program. This is ONLY used to populate editable database
// records once — the app never reads this file at runtime.
type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other'

export interface SeedExercise {
  slug: string
  name: string
  muscle: string
  secondary?: string[]
  equipment: Equipment
  bodyweight?: boolean
  measure?: 'reps' | 'seconds'
  perSide?: boolean
  instructions?: string
  cues?: string
  notes?: string
  priorityChart?: boolean
  policy?: 'double' | 'reps_only' | 'manual'
  incLb?: number
  incKg?: number
  subs?: string[]
}

export interface SeedSlot {
  slug: string
  sets: number
  reps: [number, number]
  rest: [number, number] // seconds
  priority: 'primary' | 'secondary' | 'accessory'
  optional?: boolean
  superset?: string
  notes?: string
}

export interface SeedTemplate {
  name: string
  day: number | null // 0 = Monday
  altDays?: number[]
  kind: 'lifting' | 'recovery' | 'optional'
  required: boolean
  minutes?: number
  notes?: string
  slots: SeedSlot[]
}

const WARMUP =
  '5 min StairMaster or incline treadmill · 3–5 min dynamic mobility · progressive warm-up sets before heavy lifts.'
const COOLDOWN = '10–15 min stretching.'

/** Official start of the Chicago block (a Monday). Week numbers count from here; editable in the Program editor. */
export const PROGRAM_START_DATE = '2026-12-07'

export const GUIDELINES = [
  'Four primary lifting sessions per week; Friday is optional; the weekend session can move between Saturday and Sunday.',
  'Target ~65–75 min per session (excluding sauna). Let sessions run longer rather than rushing heavy sets.',
  'Compound lifts: stop ~1–2 reps in reserve. Isolation work may approach technical failure on the final set.',
  'All listed sets are working sets — warm-up sets are extra.',
  'Never train through pain.',
].join('\n')

export const EXERCISES: SeedExercise[] = [
  // Monday
  { slug: 'barbell-row', name: 'Barbell Bent-Over Row', muscle: 'back', secondary: ['biceps', 'rear delts'], equipment: 'barbell', priorityChart: true,
    cues: 'Brace the abdomen, keep the torso stable, pull toward the lower ribs, no momentum.', subs: ['chest-supported-row', 'dumbbell-row'] },
  { slug: 'pull-up', name: 'Pull-Ups', muscle: 'back', secondary: ['biceps'], equipment: 'bodyweight', bodyweight: true, priorityChart: true,
    instructions: 'Weight field = added load (0 = bodyweight). Progress toward weighted pull-ups when the top of the range is reached.',
    cues: 'Controlled full range, no swinging.', subs: ['neutral-lat-pulldown'] },
  { slug: 'barbell-shrug', name: 'Barbell Shrugs', muscle: 'traps', equipment: 'barbell',
    cues: 'Neutral neck, deliberate elevation, brief pause at the top.', subs: ['dumbbell-shrug'] },
  { slug: 'standing-calf-raise', name: 'Standing Calf Raise', muscle: 'calves', equipment: 'machine', priorityChart: true, incLb: 10, incKg: 5,
    cues: 'Straight knees, controlled lowering, comfortable full range, no bouncing.', notes: 'Lower-leg development is a primary goal.', subs: ['leg-press-calf-raise'] },
  // Tuesday
  { slug: 'leg-press', name: 'Leg Press', muscle: 'quads', secondary: ['glutes'], equipment: 'machine', priorityChart: true, incLb: 10, incKg: 5,
    cues: 'Brace the trunk, keep the pelvis stable, use consistent depth, prioritise the quads.', subs: ['hack-squat'],
    notes: 'Traditional barbell squats are intentionally excluded from this program.' },
  { slug: 'barbell-rdl', name: 'Barbell Romanian Deadlift', muscle: 'hamstrings', secondary: ['glutes', 'lower back'], equipment: 'barbell', priorityChart: true,
    cues: 'Controlled hip hinge, slight knee bend, bar close to the legs, stop before the lower back rounds.', subs: ['dumbbell-rdl'] },
  { slug: 'seated-calf-raise', name: 'Seated Calf Raise', muscle: 'calves', equipment: 'machine', priorityChart: true, incLb: 10, incKg: 5,
    cues: 'Bent-knee calf work with a controlled range.', notes: 'Lower-leg development is a primary goal.' },
  { slug: 'tibialis-raise', name: 'Tibialis Raise', muscle: 'tibialis', equipment: 'other',
    cues: 'Controlled dorsiflexion without swinging.' },
  // Wednesday (core)
  { slug: 'hanging-leg-raise', name: 'Hanging Leg Raise', muscle: 'core', equipment: 'bodyweight', bodyweight: true,
    instructions: 'Weight field = added load (dumbbell between the feet or ankle weights); 0 = bodyweight. Add load once every set reaches the top of the range.',
    cues: 'Dead hang, ribs down, curl the pelvis up — no swinging. Lower under control.' },
  { slug: 'plank-circuit', name: 'Plank Circuit (max time)', muscle: 'core', equipment: 'bodyweight', bodyweight: true, measure: 'seconds', policy: 'reps_only',
    instructions: 'One continuous hold, as long as you can: front plank → when it fades, right side plank → left side plank → push-up (high) plank → back to front plank. Keep rotating until you drop. Log the TOTAL seconds for the round. Goal: beat the total.',
    cues: 'Straight line head to heels, glutes squeezed, no sagging hips. Switch positions instead of breaking form.' },
  // Older recovery/core work, kept in the library
  { slug: 'dead-bug', name: 'Dead Bug', muscle: 'core', equipment: 'bodyweight', bodyweight: true, perSide: true, policy: 'manual',
    cues: 'Lower back stays in contact with the floor; slow exhale on each reach.' },
  { slug: 'bird-dog', name: 'Bird Dog', muscle: 'core', equipment: 'bodyweight', bodyweight: true, perSide: true, policy: 'manual',
    cues: 'Level hips, reach long, brief hold at full extension.' },
  { slug: 'side-plank', name: 'Side Plank', muscle: 'core', equipment: 'bodyweight', bodyweight: true, perSide: true, measure: 'seconds', policy: 'reps_only',
    cues: 'Straight line from head to heels; don\'t let the hips sag.' },
  { slug: 'short-foot', name: 'Short-Foot Holds & Toe Control', muscle: 'feet', equipment: 'bodyweight', bodyweight: true, measure: 'seconds', policy: 'manual',
    instructions: 'Short-foot holds, toe splaying and big-toe/little-toe isolation. Log total seconds.' },
  // Thursday
  { slug: 'bench-press', name: 'Barbell Bench Press', muscle: 'chest', secondary: ['triceps', 'front delts'], equipment: 'barbell', priorityChart: true,
    cues: 'Stable shoulder blades, braced trunk, controlled descent. Use safety arms or a spotter.', subs: ['dumbbell-bench-press'] },
  { slug: 'overhead-press', name: 'Barbell Overhead Press', muscle: 'shoulders', secondary: ['triceps'], equipment: 'barbell', priorityChart: true,
    cues: 'Brace abdomen and glutes, avoid excessive lower-back arch, use a pain-free range.', subs: ['seated-db-press'] },
  { slug: 'db-lateral-raise', name: 'Dumbbell Lateral Raise', muscle: 'shoulders', equipment: 'dumbbell', incKg: 2,
    cues: 'Controlled movement, minimal momentum.' },
  { slug: 'cable-fly', name: 'Cable Flyes', muscle: 'chest', equipment: 'cable',
    cues: 'Controlled chest contraction within a comfortable shoulder range. Cable angle can vary (high, mid, low).' },
  { slug: 'biceps-curl', name: 'Biceps Curl', muscle: 'biceps', equipment: 'dumbbell', incKg: 2, cues: 'Controlled reps, consistent technique, no swinging.' },
  { slug: 'triceps-pushdown', name: 'Triceps Pushdown', muscle: 'triceps', equipment: 'cable', cues: 'Elbows pinned, full lockout, controlled return.' },
  // Friday optional / Saturday
  { slug: 'rear-delt-fly', name: 'Rear Delt Fly', muscle: 'rear delts', equipment: 'cable', cues: 'Lead with the elbows, no shrugging.' },
  { slug: 'chest-supported-row', name: 'Chest-Supported Row', muscle: 'back', secondary: ['rear delts'], equipment: 'machine',
    cues: 'Chest stays on the pad; pull with the elbows, pause briefly.', subs: ['dumbbell-row'] },
  { slug: 'neutral-lat-pulldown', name: 'Neutral-Grip Lat Pulldown', muscle: 'back', secondary: ['biceps'], equipment: 'cable',
    cues: 'Chest up, drive elbows down to the ribs, controlled return.' },
  { slug: 'leg-extension', name: 'Leg Extension', muscle: 'quads', equipment: 'machine', cues: 'Brief squeeze at the top, controlled lowering.' },
  { slug: 'seated-leg-curl', name: 'Seated Leg Curl', muscle: 'hamstrings', equipment: 'machine', cues: 'Hips pinned, full range, controlled return.' },
  // Substitution-only library entries
  { slug: 'dumbbell-row', name: 'One-Arm Dumbbell Row', muscle: 'back', equipment: 'dumbbell', perSide: true, cues: 'Square hips, pull to the hip.' },
  { slug: 'dumbbell-shrug', name: 'Dumbbell Shrugs', muscle: 'traps', equipment: 'dumbbell' },
  { slug: 'leg-press-calf-raise', name: 'Leg-Press Calf Raise', muscle: 'calves', equipment: 'machine', incLb: 10, incKg: 5, cues: 'Straight knees, full controlled range.' },
  { slug: 'hack-squat', name: 'Hack Squat', muscle: 'quads', equipment: 'machine', incLb: 10, incKg: 5 },
  { slug: 'dumbbell-rdl', name: 'Dumbbell Romanian Deadlift', muscle: 'hamstrings', equipment: 'dumbbell' },
  { slug: 'dumbbell-bench-press', name: 'Dumbbell Bench Press', muscle: 'chest', equipment: 'dumbbell' },
  { slug: 'seated-db-press', name: 'Seated Dumbbell Press', muscle: 'shoulders', equipment: 'dumbbell' },
]

const slot = (slug: string, sets: number, reps: [number, number], rest: [number, number], priority: SeedSlot['priority'], extra: Partial<SeedSlot> = {}): SeedSlot =>
  ({ slug, sets, reps, rest, priority, ...extra })

export const TEMPLATES: SeedTemplate[] = [
  { name: 'Back Thickness + Calves', day: 0, kind: 'lifting', required: true, minutes: 70, slots: [
    slot('barbell-row', 4, [6, 10], [120, 180], 'primary'),
    slot('pull-up', 4, [6, 12], [120, 120], 'primary'),
    slot('barbell-shrug', 3, [10, 15], [60, 90], 'secondary'),
    slot('standing-calf-raise', 4, [8, 15], [60, 90], 'secondary'),
  ] },
  { name: 'Legs + Ankles', day: 1, kind: 'lifting', required: true, minutes: 70, slots: [
    slot('leg-press', 4, [8, 12], [120, 180], 'primary'),
    slot('barbell-rdl', 4, [6, 10], [120, 180], 'primary'),
    slot('seated-leg-curl', 3, [10, 15], [60, 90], 'secondary'),
    slot('tibialis-raise', 3, [15, 25], [60, 60], 'accessory'),
  ] },
  { name: 'Core', day: 2, kind: 'recovery', required: false, minutes: 30,
    notes: 'Core session (~25–30 min): hanging leg raises, then the plank circuit. Optional — skipping never counts against you.', slots: [
    slot('hanging-leg-raise', 4, [8, 15], [90, 120], 'secondary'),
    slot('plank-circuit', 2, [60, 1200], [180, 240], 'secondary', { notes: 'Seconds per round. Round 1 is the max attempt; round 2 builds volume.' }),
  ] },
  { name: 'Chest + Shoulders + Arms', day: 3, kind: 'lifting', required: true, minutes: 75, slots: [
    slot('bench-press', 4, [5, 8], [120, 180], 'primary'),
    slot('overhead-press', 3, [6, 10], [120, 180], 'primary'),
    slot('db-lateral-raise', 3, [12, 20], [60, 60], 'accessory'),
    slot('cable-fly', 2, [10, 15], [60, 60], 'accessory'),
    slot('biceps-curl', 2, [8, 15], [60, 60], 'accessory', { superset: 'A' }),
    slot('triceps-pushdown', 2, [8, 15], [60, 60], 'accessory', { superset: 'A' }),
  ] },
  { name: 'Optional Accessories', day: 4, kind: 'optional', required: false, minutes: 40,
    notes: 'Optional. Pick any of these, or do light cardio / mobility instead. Skipping has no effect on adherence.', slots: [
    slot('biceps-curl', 2, [10, 15], [60, 60], 'accessory', { optional: true }),
    slot('triceps-pushdown', 2, [10, 15], [60, 60], 'accessory', { optional: true }),
    slot('rear-delt-fly', 3, [12, 20], [60, 60], 'accessory', { optional: true }),
    slot('standing-calf-raise', 3, [10, 15], [60, 90], 'accessory', { optional: true }),
  ] },
  { name: 'Back + Lower Body', day: 5, altDays: [6], kind: 'lifting', required: true, minutes: 70, slots: [
    slot('chest-supported-row', 4, [8, 12], [120, 120], 'secondary'),
    slot('neutral-lat-pulldown', 3, [8, 12], [90, 90], 'secondary'),
    slot('leg-extension', 3, [10, 15], [90, 90], 'accessory'),
    slot('standing-calf-raise', 4, [10, 15], [60, 90], 'secondary'),
    slot('seated-leg-curl', 3, [10, 15], [60, 90], 'accessory'),
  ] },
]

export const WARMUP_NOTES = WARMUP
export const COOLDOWN_NOTES = COOLDOWN
