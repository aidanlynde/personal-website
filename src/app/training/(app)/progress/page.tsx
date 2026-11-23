import Link from 'next/link'
import type { prioritySummaries } from '@training/repo/analytics'
import type { ExerciseRow } from '@training/repo/program'
import type { TrainingUser } from '@training/user'
import { formatWeight } from '@training/units'
import { backend } from '@/lib/training/server'
import type { weeklyTotals } from '@training/repo/analytics'
import { Sparkline } from '@/app/components/training/charts'
import WeekColumns from '@/app/components/training/WeekColumns'

export const metadata = { title: 'Progress' }

const ORDER = ['calves', 'back', 'chest', 'shoulders', 'hamstrings', 'quads']

export default async function ProgressPage() {
  const { user, priority, exercises: all, weeks } = await backend<{
    user: TrainingUser; priority: Awaited<ReturnType<typeof prioritySummaries>>; exercises: ExerciseRow[]; weeks: Awaited<ReturnType<typeof weeklyTotals>>
  }>('/pages/progress')
  // Calves first: lower-leg development is a primary goal.
  const sorted = [...priority].sort((a, b) => ORDER.indexOf(a.muscleGroup) - ORDER.indexOf(b.muscleGroup))
  const others = all.filter(e => !e.is_priority)

  return (
    <div className="tr-stack-lg">
      <div className="tr-between">
        <h1 className="tr-h1">Progress</h1>
        <div className="tr-row">
          <Link className="tr-btn tr-btn-sm" href="/training/progress/reports?kind=weekly">Weekly</Link>
          <Link className="tr-btn tr-btn-sm" href="/training/progress/reports?kind=monthly">Monthly</Link>
        </div>
      </div>
      <section className="tr-stack">
        <h2 className="tr-h2">Last 12 weeks</h2>
        <div className="tr-card"><WeekColumns weeks={weeks} /></div>
      </section>
      <section className="tr-stack">
        <h2 className="tr-h2">Priority lifts</h2>
        <div className="tr-grid-2">
          {sorted.map(p => (
            <Link key={p.id} href={`/training/progress/${p.id}`} className="tr-card" style={{ textDecoration: 'none' }}>
              <div className="tr-between">
                <strong>{p.name}</strong>
                {p.muscleGroup === 'calves' && <span className="tr-pill">Goal</span>}
              </div>
              <div className="tr-stat-v" style={{ fontSize: '1.2rem', marginTop: 4 }}>
                {p.lastWeight !== null ? <>{formatWeight(p.lastWeight, user.unit, p.isBodyweight)} <span className="tr-small tr-muted">× {p.lastReps.join('/')}</span></> : '—'}
              </div>
              <Sparkline values={p.spark.map(x => x.value)} label={`${p.name} ${p.isBodyweight ? 'total reps' : 'estimated strength'}, last ${p.spark.length} sessions`} />
              <div className={`tr-small tr-trend-${p.trend}`}>
                <span className="tr-dot" /> {p.sessions ? p.trendLabel : 'No sessions yet'}
                {p.changePct !== null && <span className="tr-muted"> · {p.changePct > 0 ? '+' : ''}{p.changePct}% since first log</span>}
              </div>
            </Link>
          ))}
        </div>
      </section>
      <section className="tr-stack">
        <h2 className="tr-h2">All exercises</h2>
        <div className="tr-card tr-card-flush">
          <ul className="tr-list">
            {others.map(e => (
              <li key={e.id}>
                <Link href={`/training/progress/${e.id}`} className="tr-list-link tr-between">
                  <span>{e.name}</span><span className="tr-muted tr-small">{e.muscle_group}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <p className="tr-muted tr-small">
        Strength figures are estimates from your logged sets (Epley formula) — they track trends, not tested maxes,
        and strength progress is only an indirect signal of muscle growth.
      </p>
    </div>
  )
}
