// Calendar helpers on 'YYYY-MM-DD' strings. All arithmetic is done in UTC on the date
// itself, so results never shift with the server's timezone. Weeks start Monday.

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

export function todayIn(timezone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const get = (t: string) => parts.find(p => p.type === t)!.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

function toUtc(d: string): Date {
  return new Date(`${d}T00:00:00Z`)
}

function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function addDays(d: string, days: number): string {
  const x = toUtc(d)
  x.setUTCDate(x.getUTCDate() + days)
  return fromUtc(x)
}

/** 0 = Monday … 6 = Sunday */
export function dayOfWeek(d: string): number {
  return (toUtc(d).getUTCDay() + 6) % 7
}

export function weekStart(d: string): string {
  return addDays(d, -dayOfWeek(d))
}

export function monthStart(d: string): string {
  return `${d.slice(0, 7)}-01`
}

export function monthEnd(d: string): string {
  const x = toUtc(monthStart(d))
  x.setUTCMonth(x.getUTCMonth() + 1)
  x.setUTCDate(0)
  return fromUtc(x)
}

export function addMonths(d: string, months: number): string {
  const x = toUtc(monthStart(d))
  x.setUTCMonth(x.getUTCMonth() + months)
  return fromUtc(x)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000)
}

export function formatDate(d: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }): string {
  return toUtc(d).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
}
