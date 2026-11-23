import Link from 'next/link'
import { notFound } from 'next/navigation'
import ProgressChart from '@/app/components/training/ProgressChart'
import { formatDate } from '@training/dates'
import type { exerciseProgress } from '@training/repo/analytics'
import type { ExerciseRow } from '@training/repo/program'
import type { TrainingUser } from '@training/user'
import { formatWeight } from '@training/units'
import { backend } from '@/lib/training/server'

export const metadata = { title: 'Exercise progress' }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function ExerciseProgressPage({ params }: { params: { exerciseId: string } }) {
  if (!UUID_RE.test(params.exerciseId)) notFound()
  const { user, exercise, progress: p } = await backend<{ user: TrainingUser; exercise: ExerciseRow; progress: Awaited<ReturnType<typeof exerciseProgress>> }>(`/pages/progress/${params.exerciseId}`)
  const bw = exercise.is_bodyweight
  const best = p.points.length ? Math.max(...p.points.map(x => x.bestE1rm)) : null

  return (
    <div className="tr-stack-lg">
      <div>
        <Link href="/training/progress" className="tr-small tr-muted">← Progress</Link>
        <h1 className="tr-h1" style={{ marginTop: 4 }}>{exercise.name}</h1>
        <div className={`tr-small tr-trend-${p.trend.status}`}><span className="tr-dot" /> {p.trend.label}
          {p.trend.status !== 'insufficient_data' && <span className="tr-muted"> · {p.trend.sessionsConsidered} comparable sessions</span>}
        </div>
      </div>

      <div className="tr-card tr-stats">
        <div className="tr-stat"><span className="tr-stat-v">{p.points.length}</span><span className="tr-stat-l">Sessions</span></div>
        <div className="tr-stat"><span className="tr-stat-v">{p.points.length ? formatWeight(p.points.at(-1)!.workingWeight, user.unit, bw) : '—'}</span><span className="tr-stat-l">Current load</span></div>
        {!bw && <div className="tr-stat"><span className="tr-stat-v">{best ? `${Math.round(best)}` : '—'}</span><span className="tr-stat-l">Best est. 1RM ({user.unit})</span></div>}
        <div className="tr-stat"><span className="tr-stat-v">{p.trend.changePct !== null ? `${p.trend.changePct > 0 ? '+' : ''}${p.trend.changePct}%` : '—'}</span><span className="tr-stat-l">Trend change</span></div>
      </div>

      <div className="tr-card">
        <ProgressChart points={p.points} unit={user.unit} isBodyweight={bw} />
      </div>

      {(p.trend.status === 'possible_plateau' || p.trend.status === 'persistent_plateau' || p.trend.status === 'declining') && (
        <div className="tr-callout tr-callout-warn">
          {p.trend.status === 'declining'
            ? 'Recent sessions are meaningfully below your best. Possible accumulated fatigue — review sleep and recovery before pushing intensity.'
            : `No meaningful improvement for ${p.trend.sessionsSinceImprovement} sessions (${p.trend.daysSinceImprovement} days). Review execution, rest periods, sleep, recovery and whether food intake has been sufficient.`}
        </div>
      )}

      {p.otherConfigurations.length > 0 && (
        <p className="tr-muted tr-small">Showing equipment setup “{p.equipmentKey}”. Sessions on other setups ({p.otherConfigurations.join(', ')}) aren&apos;t compared.</p>
      )}

      {p.prs.length > 0 && (
        <section className="tr-stack">
          <h2 className="tr-h2">Records</h2>
          <div className="tr-card tr-card-flush">
            <ul className="tr-list">
              {p.prs.slice(0, 8).map((r, i) => (
                <li key={i} className="tr-between tr-small">
                  <span>{r.kind === 'load' ? `Load ${formatWeight(r.value, user.unit, bw)}` : r.kind === 'reps' ? `${r.value} reps @ ${formatWeight(r.weight ?? 0, user.unit, bw)}` : `Est. 1RM ${Math.round(r.value)} ${user.unit}`}</span>
                  <span className="tr-muted">{formatDate(r.date)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="tr-stack">
        <h2 className="tr-h2">Sessions</h2>
        <div className="tr-card tr-card-flush tr-table-wrap">
          <table className="tr-table">
            <thead><tr><th>Date</th><th>Sets</th><th>{bw ? 'Reps' : 'Est. 1RM'}</th></tr></thead>
            <tbody>
              {[...p.points].reverse().map(x => (
                <tr key={x.sessionId}>
                  <td><Link href={`/training/workout/${x.sessionId}`}>{formatDate(x.date, { month: 'short', day: 'numeric', year: '2-digit' })}</Link></td>
                  <td>{x.sets}</td>
                  <td>{bw ? x.totalReps : Math.round(x.bestE1rm)}</td>
                </tr>
              ))}
              {!p.points.length && <tr><td colSpan={3} className="tr-muted">No sessions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
