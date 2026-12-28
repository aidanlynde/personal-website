// Daily readiness check-in, day mode resolution and deliberate rest days.
import { query, type Queryable } from '../db'
import { addDays, daysBetween } from '../dates'
import { DAY_MODE_BLURB, DAY_MODE_LABEL, suggestDayMode, type DayMode, type Readiness, type RestReason } from '../progression'

export const REST_REASON_LABEL: Record<RestReason, string> = {
  pain: 'Pain / tweak',
  sick: 'Sick',
  tired: 'Run down',
  busy: 'Busy',
  planned: 'Planned rest',
}

export interface RestDay { date: string; reason: RestReason; note: string | null }

export interface TodayReadiness {
  date: string
  checkedIn: boolean
  readiness: Readiness | null
  painNote: string | null
  restDay: RestDay | null
  /** The mode suggested from the check-in / recent rest. */
  suggestedMode: DayMode
  why: string
  /** The mode in effect today: a manual pick if there is one, else the suggestion. */
  mode: DayMode
  overridden: boolean
  label: string
  blurb: string
}

async function rows<T>(db: Queryable | undefined, sql: string, params: unknown[]): Promise<T[]> {
  return db ? ((await db.query(sql, params)).rows as T[]) : query<T>(sql, params)
}

export async function restDaysBetween(userId: string, start: string, end: string, db?: Queryable): Promise<RestDay[]> {
  return rows<RestDay>(db,
    `SELECT rest_date AS date, reason, note FROM training_rest_days WHERE user_id = $1 AND rest_date BETWEEN $2 AND $3 ORDER BY rest_date`,
    [userId, start, end])
}

/** Readiness, rest status and the resolved day mode for one date. */
export async function readinessFor(userId: string, date: string, db?: Queryable): Promise<TodayReadiness> {
  const [log] = await rows<{ readiness: Readiness | null; pain_note: string | null; day_mode: DayMode | null }>(db,
    'SELECT readiness, pain_note, day_mode FROM training_recovery_logs WHERE user_id = $1 AND log_date = $2', [userId, date])
  const recent = await restDaysBetween(userId, addDays(date, -3), date, db)
  const restDay = recent.find(r => r.date === date) ?? null
  // A rest in the last 3 days only shapes today if no workout has happened since it.
  const lastRest = recent.filter(r => r.date < date).at(-1) ?? null
  let recentRest: { reason: RestReason; daysAgo: number } | null = null
  if (lastRest) {
    const [since] = await rows<{ n: number }>(db,
      `SELECT COUNT(*)::int AS n FROM training_sessions WHERE user_id = $1 AND status <> 'abandoned'
       AND session_date > $2 AND session_date < $3`, [userId, lastRest.date, date])
    if (!since?.n) recentRest = { reason: lastRest.reason, daysAgo: daysBetween(lastRest.date, date) }
  }
  const readiness = log?.readiness ?? null
  // A pain note only counts as "hurts today" when it came with today's readiness check-in.
  const s = suggestDayMode({ readiness, painToday: Boolean(log?.pain_note && readiness !== null), recentRest })
  const mode = log?.day_mode ?? s.mode
  return {
    date,
    checkedIn: readiness !== null,
    readiness,
    painNote: log?.pain_note ?? null,
    restDay,
    suggestedMode: s.mode,
    why: s.why,
    mode,
    overridden: Boolean(log?.day_mode) && log!.day_mode !== s.mode,
    label: DAY_MODE_LABEL[mode],
    blurb: DAY_MODE_BLURB[mode],
  }
}

/**
 * Upsert today's check-in. Only the fields present are written, so this never wipes the
 * sleep/energy/soreness logged with a finished workout (and vice versa).
 */
export async function putCheckin(userId: string, date: string, input: {
  readiness?: Readiness | null; painNote?: string | null; dayMode?: DayMode | null
}): Promise<void> {
  const cols: string[] = []
  const vals: unknown[] = [userId, date]
  const set = (col: string, v: unknown) => { vals.push(v); cols.push(col) }
  if ('readiness' in input) set('readiness', input.readiness ?? null)
  if ('painNote' in input) set('pain_note', input.painNote ?? null)
  if ('dayMode' in input) set('day_mode', input.dayMode ?? null)
  if (!cols.length) return
  await query(
    `INSERT INTO training_recovery_logs (user_id, log_date, ${cols.join(', ')})
     VALUES ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(', ')})
     ON CONFLICT (user_id, log_date) DO UPDATE SET ${cols.map(c => `${c} = EXCLUDED.${c}`).join(', ')}, updated_at = NOW()`,
    vals)
}

export async function putRestDay(userId: string, date: string, reason: RestReason, note: string | null): Promise<void> {
  await query(
    `INSERT INTO training_rest_days (user_id, rest_date, reason, note) VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id, rest_date) DO UPDATE SET reason = EXCLUDED.reason, note = EXCLUDED.note, updated_at = NOW()`,
    [userId, date, reason, note])
}

export async function removeRestDay(userId: string, date: string): Promise<void> {
  await query('DELETE FROM training_rest_days WHERE user_id = $1 AND rest_date = $2', [userId, date])
}
