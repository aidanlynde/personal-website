// Engine thresholds. Every number here is a starting assumption meant to be refined
// against real training history — change them in one place and the tests document the
// behaviour each one controls.
export const ENGINE_VERSION = 'dp-1.1' // 1.1: day modes (readiness), near-top counts as top, timed-hold steps

export const THRESHOLDS = {
  /**
   * Comparison constant for bodyweight exercises (pull-ups): effective load =
   * reference + added load. Not body-weight tracking — it only decides how much an
   * extra 5 lb on the belt "counts" relative to an extra rep when estimating strength.
   */
  bodyweightReferenceLb: 180,

  /** Score gain (%) that counts as a real improvement. +1 rep on one of four sets ≈ 0.6%, +3 reps ≈ 2%. */
  improvementPct: 1.0,

  /**
   * Score drop (%) that counts as "worse" when loads differ. Larger than improvementPct
   * because Epley estimates across different loads are noisy (135×10 → 140×8 is −1.5%).
   */
  worsePct: 2.5,

  /** Same-load sessions: total-rep drop (over common sets) that counts as worse. */
  worseRepsSameLoad: 2,

  /** Need at least this many comparable sessions before reporting any trend. */
  minSessionsForTrend: 3,

  /** Sessions without improvement → possible plateau (≈3 weeks for a once-weekly lift)… */
  possiblePlateauSessions: 3,
  /** …but only once at least this many days have passed (twice-weekly lifts). */
  possiblePlateauDays: 14,

  persistentPlateauSessions: 6,
  persistentPlateauDays: 35,

  /** Two consecutive sessions this far (%) below the best smoothed score → declining. */
  declinePct: 4,
  declineSessions: 2,

  /** A session counts toward trends only if at least this fraction of planned sets was done. */
  minCompletionForTrend: 0.5,

  /** If every working set beat the rep ceiling by this many reps, allow a two-increment jump. */
  doubleJumpExcessReps: 3,

  /** Average RIR at or below this on a primary lift = maximal effort; consolidate before adding load. */
  maxEffortRir: 0.5,

  /** Two sessions below the rep floor at one load → reduce by this fraction. */
  reduceLoadFraction: 0.1,
} as const

export type Thresholds = typeof THRESHOLDS
