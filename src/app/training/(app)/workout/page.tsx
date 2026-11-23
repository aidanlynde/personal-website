import { redirect } from 'next/navigation'
import StartButton from '@/app/components/training/StartButton'
import { DAY_NAMES } from '@training/dates'
import type { TemplateRow } from '@training/repo/program'
import { backend } from '@/lib/training/server'

export const metadata = { title: 'Workout' }

export default async function WorkoutIndex() {
  const data = await backend<{ inProgressId: string | null; todayDow: number; templates: TemplateRow[] }>('/pages/workout')
  if (data.inProgressId) redirect(`/training/workout/${data.inProgressId}`)
  const { templates, todayDow: dow } = data
  const sorted = [...templates].sort((a, b) => Number(b.dayOfWeek === dow || b.altDays.includes(dow)) - Number(a.dayOfWeek === dow || a.altDays.includes(dow)))

  return (
    <div className="tr-stack-lg">
      <h1 className="tr-h1">Start a workout</h1>
      <div className="tr-stack">
        {sorted.map(t => {
          const isToday = t.dayOfWeek === dow || t.altDays.includes(dow)
          return (
            <div key={t.id} className="tr-card tr-stack" style={isToday ? { outline: '2px solid #1a1a1a' } : undefined}>
              <div className="tr-between">
                <div>
                  <div className="tr-eyebrow">
                    {t.dayOfWeek !== null ? DAY_NAMES[t.dayOfWeek] : 'Any day'}
                    {t.altDays.length ? ` / ${t.altDays.map(d => DAY_NAMES[d]).join(', ')}` : ''}
                    {isToday ? ' · today' : ''}{!t.isRequired ? ' · optional' : ''}
                  </div>
                  <div className="tr-h2">{t.name}</div>
                </div>
                <StartButton templateId={t.id} label="Start" size="md" variant={isToday ? 'primary' : 'default'} />
              </div>
              <p className="tr-muted tr-small">{t.exercises.map(e => e.exercise_name).join(' · ') || 'No exercises'}</p>
            </div>
          )
        })}
        <div className="tr-card tr-between">
          <div>
            <div className="tr-h2">Freestyle</div>
            <p className="tr-muted tr-small">Empty session — add any exercises.</p>
          </div>
          <StartButton templateId={null} label="Start" size="md" variant="default" />
        </div>
      </div>
    </div>
  )
}
