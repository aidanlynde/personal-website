import { formatWeight, type Unit } from '../units'
import type { Decision, Reason, Recommendation, ReviewTopic, TrendResult } from './types'
import { DAY_MODE_LABEL } from './daymode'

export const TREND_LABEL: Record<TrendResult['status'], string> = {
  insufficient_data: 'Not enough data',
  progressing: 'Progressing',
  stable: 'Stable',
  possible_plateau: 'Possible plateau',
  persistent_plateau: 'Persistent plateau',
  declining: 'Declining',
}

const REVIEW_TEXT: Record<ReviewTopic, string> = {
  execution: 'Review execution — consistent range of motion, tempo and setup.',
  rest: 'Check rest periods between heavy sets are long enough.',
  sleep: 'Look at recent sleep.',
  recovery: 'Review general recovery between sessions.',
  food: 'Consider whether food intake has been sufficient lately.',
  fatigue: 'Accumulated fatigue is possible — consider an easier week before pushing intensity.',
  programming: 'Consider adjusting programming for this lift at the next training block (rep range or variation).',
}

export function reviewText(topic: ReviewTopic): string {
  return REVIEW_TEXT[topic]
}

function reasonText(r: Reason, unit: Unit, bw: boolean): string | null {
  const w = (n: number) => formatWeight(n, unit, bw)
  switch (r.code) {
    case 'no_history':
      return `No history yet. Pick a load you can lift for ${r.repMin}–${r.repMax} reps with about 2 reps in reserve.`
    case 'hit_top':
      return r.exceededBy > 0
        ? `All ${r.sets} working sets beat the ${r.repMax}-rep ceiling (by ${r.exceededBy}+ reps).`
        : r.exceededBy < 0
          ? `Working sets reached the ${r.repMax}-rep ceiling (within one rep).`
          : `All ${r.sets} working sets reached the ${r.repMax}-rep ceiling.`
    case 'max_effort_compound':
      return `Average reps in reserve was ${r.avgRir.toFixed(1)} — at the limit. Repeat the load once to consolidate before adding weight.`
    case 'within_range':
      return `Last time: ${r.reps.join(' / ')} (target ${r.repMin}–${r.repMax}).`
    case 'below_range':
      return `Last time: ${r.reps.join(' / ')} — most sets fell below ${r.repMin} reps. No load increase.`
    case 'below_range_repeat':
      return 'Second session in a row below the rep floor at this load, so the load comes down slightly.'
    case 'new_load':
      return `First session after moving from ${w(r.from)} to ${w(r.to)}; repeat the load and work every set up to the rep floor.`
    case 'load_change_not_regression':
      return `Load went up ${w(r.from)} → ${w(r.to)}; estimated strength changed ${r.scoreChangePct > 0 ? '+' : ''}${r.scoreChangePct}%, which is normal after a load increase — not a regression.`
    case 'incomplete':
      return `Only ${r.completed} of ${r.planned} working sets were logged — complete all sets at this load before increasing.`
    case 'vs_previous': {
      const c = r.comparison
      if (c.sameLoad) {
        const word = Math.abs(c.repsDelta) === 1 ? 'rep' : 'reps'
        if (c.repsDelta > 0) return `+${c.repsDelta} ${word} versus the previous session at the same load.`
        if (c.repsDelta < 0) return `${c.repsDelta} ${word} versus the previous session at the same load.`
        return 'Same reps as the previous session at this load.'
      }
      return `Estimated strength ${c.scoreChangePct >= 0 ? '+' : ''}${c.scoreChangePct}% versus the previous session.`
    }
    case 'rest_check':
      return `Make sure you're resting the full ~${Math.round(r.restSeconds / 60 * 10) / 10} min between sets.`
    case 'pain_reported':
      return 'Pain was reported last session — no load increase. Never train through pain; substitute or reduce range if it persists.'
    case 'technique_flagged':
      return 'Technique was flagged last session — keep the load and clean up execution first.'
    case 'manual_policy':
      return 'This exercise uses manual progression — the load stays where you set it.'
    case 'reps_only_ceiling':
      return `Rep ceiling reached. Consider adding load or a harder variation; reps are capped at ${r.repMax}.`
    case 'capped_increase':
      return `Increase limited to ${r.maxIncreasePct}% of the current load for safety.`
    case 'trend':
      if (r.trend.status === 'insufficient_data') return null
      if (r.trend.status === 'possible_plateau' || r.trend.status === 'persistent_plateau') {
        return `${TREND_LABEL[r.trend.status]}: no meaningful improvement across the last ${r.trend.sessionsSinceImprovement} comparable sessions (${r.trend.daysSinceImprovement} days).`
      }
      if (r.trend.status === 'declining') return 'Declining: the last sessions are meaningfully below your recent best.'
      return `Trend: ${TREND_LABEL[r.trend.status].toLowerCase()}.`
    case 'decline_blocks_increase':
      return 'Because performance has been declining, the load is held instead of increased.'
    case 'recovery_context': {
      const bits = [
        r.recovery.sleep === 'poor' && 'poor sleep',
        r.recovery.energy === 'low' && 'low energy',
        r.recovery.soreness === 'high' && 'high soreness',
        r.recovery.painNote && 'a pain note',
      ].filter(Boolean)
      return `Recent check-in noted ${bits.join(', ')} — useful context, not necessarily the cause.`
    }
    case 'day_mode': {
      const m = DAY_MODE_LABEL[r.mode]
      switch (r.detail) {
        case 'push_load': return `${m} day: you were within two reps of the ceiling on every set, so the weight goes up today.`
        case 'push_reps': return `${m} day: aim for one more rep on every set.`
        case 'reps': return `${m} day: same weight, build reps.`
        case 'reps_instead_of_load': return `${m} day: you've earned a weight jump, but today builds reps at this weight instead.`
        case 'hold': return `${m} day: repeat last session. Holding your numbers still counts.`
        case 'light': return `${m} day: about 10% lighter at the same reps. Drop the last set if anything complains.`
        case 'unchanged': return `${m} day: nothing to change on this exercise.`
      }
      return null
    }
    case 'day_mode_blocked':
      return `${DAY_MODE_LABEL[r.mode]} day doesn't change this exercise (the reason above takes priority).`
  }
}

function summaryText(d: Decision, unit: Unit, bw: boolean): string {
  const w = d.suggestedWeight === null ? '' : formatWeight(d.suggestedWeight, unit, bw)
  const reps = d.targetReps.join('/')
  switch (d.action) {
    case 'establish_baseline':
      return 'Establish a baseline load today.'
    case 'increase_load':
      return `Increase to ${w}.`
    case 'increase_reps':
      return `Stay at ${w}, aim for ${reps}.`
    case 'maintain':
      return d.targetReps.length ? `Stay at ${w}, aim for ${reps}.` : `Stay at ${w}.`
    case 'reduce_load':
      return `Reduce to ${w}.`
    case 'hold_pain':
      return `Hold at ${w} — pain reported.`
    case 'hold_technique':
      return `Hold at ${w} — focus on technique.`
    case 'light_day':
      return `Light day: ${w}, aim for ${reps}.`
  }
}

/** Turn a structured decision into human-readable text. */
export function explain(d: Decision, unit: Unit, isBodyweight: boolean): Recommendation {
  const explanation = d.reasons
    .map(r => reasonText(r, unit, isBodyweight))
    .filter((s): s is string => !!s)
  return { ...d, summary: summaryText(d, unit, isBodyweight), explanation: explanation.concat(d.review.map(reviewText)) }
}
