import Link from 'next/link'
import { duration } from '@/app/components/training/format'
import { formatDate, weekStart } from '@training/dates'
import type { SessionSummary } from '@training/repo/sessions'
import { backend } from '@/lib/training/server'

export const metadata = { title: 'History' }

export default async function HistoryPage() {
  const { sessions } = await backend<{ sessions: SessionSummary[] }>('/pages/history')
  const weeks = new Map<string, typeof sessions>()
  for (const s of sessions) {
    const w = weekStart(s.session_date)
    weeks.set(w, [...(weeks.get(w) ?? []), s])
  }

  return (
    <div className="tr-stack-lg">
      <div className="tr-between">
        <h1 className="tr-h1">History</h1>
        <div className="tr-row">
          <Link className="tr-btn tr-btn-sm" href="/training/progress/reports?kind=weekly">Weekly report</Link>
          <Link className="tr-btn tr-btn-sm" href="/training/progress/reports?kind=monthly">Monthly</Link>
        </div>
      </div>
      {sessions.length === 0 && <div className="tr-card tr-muted">No workouts logged yet.</div>}
      {Array.from(weeks.entries()).map(([w, list]) => (
        <section key={w} className="tr-stack">
          <div className="tr-between">
            <h2 className="tr-eyebrow">Week of {formatDate(w, { month: 'short', day: 'numeric' })}</h2>
            <Link href={`/training/progress/reports?kind=weekly&date=${w}`} className="tr-small tr-muted">Report →</Link>
          </div>
          <div className="tr-card tr-card-flush">
            <ul className="tr-list">
              {list.map(s => (
                <li key={s.id}>
                  <Link href={`/training/workout/${s.id}`} className="tr-list-link">
                    <div className="tr-between">
                      <strong>{s.name}</strong>
                      <span className="tr-small tr-muted">{formatDate(s.session_date)}</span>
                    </div>
                    <div className="tr-small tr-muted tr-num">
                      {s.status === 'in_progress' ? 'In progress · ' : ''}{s.exercises} exercises · {s.working_sets} working sets
                      {s.completed_at ? ` · ${duration(new Date(s.started_at).toISOString(), new Date(s.completed_at).toISOString())}` : ''}
                      {!s.is_required ? ' · optional' : ''}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}
    </div>
  )
}
