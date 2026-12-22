// Which day it is. Like Wordle, the day follows the player's own calendar: a new mountain at local midnight.
// Puzzle numbers count from the epoch (day 1).

export const EPOCH = process.env.NEXT_PUBLIC_EPOCH || '2026-12-22';

const DAY = 86400000;
const utc = (key: string) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };

/** the local calendar date as YYYY-MM-DD */
export function todayKey(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export const isDayKey = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s));

/** puzzle number for a date key: the epoch is #1 */
export const dayNumber = (key: string) => Math.round((utc(key) - utc(EPOCH)) / DAY) + 1;

export const keyOfNumber = (n: number) => new Date(utc(EPOCH) + (n - 1) * DAY).toISOString().slice(0, 10);

/** ms until the next local midnight */
export function msToTomorrow(now = new Date()) {
  const t = new Date(now); t.setHours(24, 0, 0, 0);
  return t.getTime() - now.getTime();
}

/**
 * The server accepts a day only while it is "today" somewhere on Earth (UTC-12 .. UTC+14), plus a little grace for a
 * run that finished just after midnight.
 */
export function dayIsOpen(key: string, nowMs = Date.now()) {
  const start = utc(key) - 14 * 3600000, end = utc(key) + DAY + 12 * 3600000 + 15 * 60000;
  return nowMs >= start && nowMs <= end;
}
