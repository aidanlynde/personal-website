// Pure scheduling logic: which template is "today" and which is next.
import { addDays, dayOfWeek } from './dates'

export interface ScheduleTemplate {
  id: string
  name: string
  dayOfWeek: number | null
  altDays: number[]
  kind: 'lifting' | 'recovery' | 'optional'
  isRequired: boolean
}

export interface ScheduledEntry<T extends ScheduleTemplate> {
  template: T
  date: string
  isAlternate: boolean
}

/**
 * Today's workout: the template scheduled for today's weekday, or one whose alternate day
 * is today and which hasn't been done yet this week (e.g. Saturday's session moved to Sunday).
 * `doneThisWeek` = template IDs with a non-abandoned session this week.
 */
export function todaysWorkout<T extends ScheduleTemplate>(
  templates: T[], today: string, doneThisWeek: Set<string>,
): ScheduledEntry<T> | null {
  const dow = dayOfWeek(today)
  const primary = templates.find(t => t.dayOfWeek === dow)
  if (primary) return { template: primary, date: today, isAlternate: false }
  const alt = templates.find(t => t.altDays.includes(dow) && !doneThisWeek.has(t.id))
  return alt ? { template: alt, date: today, isAlternate: true } : null
}

/** The next scheduled template strictly after today (prefers required sessions). */
export function nextWorkout<T extends ScheduleTemplate>(templates: T[], today: string, requiredOnly = true): ScheduledEntry<T> | null {
  for (let i = 1; i <= 7; i++) {
    const date = addDays(today, i)
    const dow = dayOfWeek(date)
    const t = templates.find(x => x.dayOfWeek === dow && (!requiredOnly || x.isRequired))
    if (t) return { template: t, date, isAlternate: false }
  }
  return requiredOnly ? nextWorkout(templates, today, false) : null
}
