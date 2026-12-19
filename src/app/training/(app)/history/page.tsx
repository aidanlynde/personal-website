import Link from 'next/link'
import { duration } from '@/app/components/training/format'
import { formatDate, weekStart } from '@training/dates'
import type { SessionSummary } from '@training/repo/sessions'
import { backend } from '@/lib/training/server'

interface RestRow { date: string; reason: string; label: string; note: string | null }

export const metadata = { title: 'History' }

export default async function HistoryPage() {
  const { sessions, restDays } = await backend<{ sessions: SessionSummary[]; restDays: RestRow[] }>('/pages/history')
  type Entry = { kind: 'session'; date: string; s: SessionSummary } | { kind: 'rest'; date: string; r: RestRow }
  const entries: Entry[] = [
    ...sessions.map(s => ({ kind: 'session' as const, date: s.session_date, s })),
    ...(restDays ?? []).map(r => ({ kind: 'rest' as const, date: r.date, r })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  const weeks = new Map<string, Entry[]>()
  for (const e of entries) {
    const w = weekStart(e.date)
    weeks.set(w, [...(weeks.get(w) ?? []), e])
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
      {entries.length === 0 && <div className="tr-card tr-muted">No workouts logged yet.</div>}
      {Array.from(weeks.entries()).map(([w, list]) => (
        <section key={w} className="tr-stack">
          <div className="tr-between">
            <h2 className="tr-eyebrow">Week of {formatDate(w, { month: 'short', day: 'numeric' })}</h2>
            <Link href={`/training/progress/reports?kind=weekly&date=${w}`} className="tr-small tr-muted">Report →</Link>
          </div>
          <div className="tr-card tr-card-flush">
            <ul className="tr-list">
              {list.map(e => e.kind === 'rest' ? (
                <li key={`rest-${e.date}`}>
                  <div className="tr-between">
                    <span><strong>Rest day</strong> <span className="tr-pill">{e.r.label}</span></span>
                    <span className="tr-small tr-muted">{formatDate(e.date)}</span>
                  </div>
                  <div className="tr-small tr-muted">{e.r.note ? `${e.r.note} · ` : ''}Deliberate rest — not a missed session</div>
                </li>
              ) : (({ s }) => (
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
              ))(e))}
            </ul>
          </div>
        </section>
      ))}
    </div>
  )
}
