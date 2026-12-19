import type { Unit } from '../units'

export type SetKind = 'warmup' | 'working'
export type Priority = 'primary' | 'secondary' | 'accessory'
export type ProgressionPolicy = 'double' | 'reps_only' | 'manual'

/** A set as logged (raw, any unit). */
export interface LoggedSet {
  kind: SetKind
  weight: number | null
  unit: Unit
  reps: number | null
  rir: number | null
  completed: boolean
  skipped: boolean
}

/** One exercise's performance within one session, as stored. */
export interface PerformanceInput {
  sessionId: string
  date: string // YYYY-MM-DD
  exerciseId: string
  equipmentKey: string
  isBodyweight: boolean
  plannedSets: number | null
  repMin: number | null
  repMax: number | null
  techniqueOk: boolean | null
  painFlag: boolean
  sets: LoggedSet[]
}

export interface NormalizedSet {
  weight: number // in the analysis unit; for bodyweight exercises this is the ADDED load
  reps: number
  rir: number | null
}

/** Completed working sets only, converted to one unit, with derived metrics. */
export interface Performance {
  sessionId: string
  date: string
  exerciseId: string
  equipmentKey: string
  isBodyweight: boolean
  plannedSets: number | null
  repMin: number | null
  repMax: number | null
  techniqueOk: boolean | null
  painFlag: boolean
  sets: NormalizedSet[]
  /** The load used for most working sets (ties → heavier). Drives double progression. */
  workingWeight: number
  /** Sets performed at workingWeight. */
  workingSets: NormalizedSet[]
  totalReps: number
  /** Σ load × reps over working sets (added load for bodyweight exercises). */
  volume: number
  /** Best single-set estimated 1RM (Epley). An estimate — never a tested max. */
  bestE1rm: number
  /** Mean estimated 1RM across all completed working sets: the trend "performance score". */
  score: number
  avgRir: number | null
}

export interface ProgressionConfig {
  policy: ProgressionPolicy
  /** Smallest achievable load jump in the analysis unit (e.g. 5 lb barbell, 2.5 kg). */
  increment: number
  /** Hard cap on any single recommended increase, as % of current effective load. */
  maxIncreasePct: number
}

export interface Target {
  sets: number
  repMin: number
  repMax: number
  priority: Priority
  restSeconds: number | null
  /** Timed holds progress in ~5% steps instead of +1. */
  measure?: 'reps' | 'seconds'
}

export type DayMode = 'push' | 'normal' | 'reps' | 'hold' | 'light'
export type Readiness = 'fresh' | 'normal' | 'rundown'
export type RestReason = 'pain' | 'sick' | 'tired' | 'busy' | 'planned'

export type TrendStatus =
  | 'insufficient_data'
  | 'progressing'
  | 'stable'
  | 'possible_plateau'
  | 'persistent_plateau'
  | 'declining'

export interface TrendResult {
  status: TrendStatus
  sessionsConsidered: number
  sessionsSinceImprovement: number
  daysSinceImprovement: number
  /** % change of the smoothed score from the first to the latest considered session. */
  changePct: number | null
}

export type Verdict = 'better' | 'similar' | 'worse'

export interface Comparison {
  verdict: Verdict
  sameLoad: boolean
  loadChange: number
  /** Rep difference over sets present in both sessions (only meaningful when sameLoad). */
  repsDelta: number
  scoreChangePct: number
  volumeChangePct: number
  setsDelta: number
}

export interface RecoveryContext {
  energy: 'low' | 'normal' | 'high' | null
  sleep: 'poor' | 'okay' | 'good' | null
  soreness: 'low' | 'moderate' | 'high' | null
  painNote: string | null
}

export type Action =
  | 'establish_baseline'
  | 'increase_load'
  | 'increase_reps'
  | 'maintain'
  | 'reduce_load'
  | 'hold_pain'
  | 'hold_technique'
  | 'light_day'

/** Structured reason codes; text lives in explain.ts. */
export type Reason =
  | { code: 'no_history'; repMin: number; repMax: number }
  | { code: 'hit_top'; sets: number; repMax: number; exceededBy: number }
  | { code: 'max_effort_compound'; avgRir: number }
  | { code: 'within_range'; reps: number[]; repMin: number; repMax: number }
  | { code: 'below_range'; reps: number[]; repMin: number }
  | { code: 'below_range_repeat' }
  | { code: 'new_load'; from: number; to: number }
  | { code: 'load_change_not_regression'; from: number; to: number; scoreChangePct: number }
  | { code: 'incomplete'; completed: number; planned: number }
  | { code: 'vs_previous'; comparison: Comparison }
  | { code: 'rest_check'; restSeconds: number }
  | { code: 'pain_reported' }
  | { code: 'technique_flagged' }
  | { code: 'manual_policy' }
  | { code: 'reps_only_ceiling'; repMax: number }
  | { code: 'capped_increase'; maxIncreasePct: number }
  | { code: 'trend'; trend: TrendResult }
  | { code: 'decline_blocks_increase' }
  | { code: 'recovery_context'; recovery: RecoveryContext }
  | { code: 'day_mode'; mode: DayMode; detail: 'push_load' | 'push_reps' | 'reps' | 'reps_instead_of_load' | 'hold' | 'light' | 'unchanged' }
  | { code: 'day_mode_blocked'; mode: DayMode }

export type ReviewTopic = 'recovery' | 'sleep' | 'food' | 'execution' | 'rest' | 'fatigue' | 'programming'

export interface Decision {
  action: Action
  suggestedWeight: number | null
  targetReps: number[]
  trend: TrendResult
  reasons: Reason[]
  review: ReviewTopic[]
  /** Comparable working weight from the last session (context for the UI). */
  lastWeight: number | null
  /** The day mode applied on top of the base decision (absent = normal). */
  dayMode?: DayMode
}

export interface Recommendation extends Decision {
  summary: string
  explanation: string[]
}
