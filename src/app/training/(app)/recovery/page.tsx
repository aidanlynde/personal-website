import RecoveryPage from '@/app/components/training/RecoveryPage'
import { backend } from '@/lib/training/server'
import type { RecoveryValue } from '@/app/components/training/RecoveryForm'

export const metadata = { title: 'Recovery' }

export default async function Page() {
  const { date, recovery: r, sauna: s } = await backend<{ date: string; recovery: { energy: RecoveryValue['recovery']['energy']; sleep: RecoveryValue['recovery']['sleep']; soreness: RecoveryValue['recovery']['soreness']; pain_note: string | null; cooldown: boolean; stretching: boolean; hydration: boolean; meal: boolean } | null; sauna: { completed: boolean; duration_minutes: number | null; notes: string | null } | null }>('/pages/recovery')
  const initial: RecoveryValue | null = r || s ? {
    recovery: r
      ? { energy: r.energy, sleep: r.sleep, soreness: r.soreness, painNote: r.pain_note, cooldown: r.cooldown, stretching: r.stretching, hydration: r.hydration, meal: r.meal }
      : { energy: null, sleep: null, soreness: null, painNote: null, cooldown: false, stretching: false, hydration: false, meal: false },
    sauna: s ? { completed: s.completed, durationMinutes: s.duration_minutes, notes: s.notes } : null,
  } : null
  return <RecoveryPage date={date} initial={initial} />
}
