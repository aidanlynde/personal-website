import Link from 'next/link'
import StartButton from '@/app/components/training/StartButton'
import TodayCheckin from '@/app/components/training/TodayCheckin'
import { DAY_NAMES, formatDate } from '@training/dates'
import type { dashboardData } from '@training/repo/analytics'
import type { TrainingUser } from '@training/user'
import { formatWeight } from '@training/units'
import { backend } from '@/lib/training/server'
import { Sparkline } from '@/app/components/training/charts'

type DashboardData = Awaited<ReturnType<typeof dashboardData>> & { user: TrainingUser }

export const metadata = { title: 'Dashboard' }

export default async function Dashboard() {
  const d = await backend<DashboardData>('/pages/dashboard')
  const user = d.user

  if (!d.program) {
    return (
      <div className="tr-card tr-stack">
        <h1 className="tr-h2">No active program</h1>
        <p className="tr-muted">Create or activate a program to get started.</p>
        <Link className="tr-btn" href="/training/program">Open program editor</Link>
      </div>
    )
  }

  const t = d.todays
  const calves = d.priority.filter(p => p.muscleGroup === 'calves')
  const otherPriority = d.priority.filter(p => p.muscleGroup !== 'calves' && p.sessions > 0)

  return (
    <div className="tr-stack-lg">
      <div className="tr-between">
        <div>
          <div className="tr-eyebrow">{formatDate(d.today, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h1 className="tr-h1">{d.week ? `Week ${d.week}` : d.startsOn ? `Starts ${formatDate(d.startsOn, { month: 'short', day: 'numeric' })}` : d.program.name}</h1>
        </div>
        <div className="tr-pill tr-num" title="Required sessions completed this week (rest days with a reason don't count against you)">
          {d.weekCompleted}/{d.plannedPerWeek} this week{d.weekRested.length ? ` · ${d.weekRested.length} rested` : ''}
        </div>
      </div>

      {d.startsOn && (
        <div className="tr-callout">
          <strong>{d.program.name}</strong> starts {formatDate(d.startsOn, { weekday: 'long', month: 'long', day: 'numeric' })}
          {' '}— in {d.daysUntilStart} day{d.daysUntilStart === 1 ? '' : 's'}. Sessions logged before then still count toward your history and suggestions.
        </div>
      )}

      {!d.inProgress && !t?.done && <TodayCheckin initial={d.readiness} />}

      {/* Primary action */}
      {d.inProgress ? (
        <section className="tr-card tr-card-dark tr-stack">
          <div className="tr-eyebrow">In progress</div>
          <div className="tr-h2">{d.inProgress.name}</div>
          <p className="tr-muted tr-small">{d.inProgress.working_sets} working sets logged · started {formatDate(d.inProgress.session_date)}</p>
          <Link href={`/training/workout/${d.inProgress.id}`} className="tr-btn tr-btn-lg tr-btn-block" style={{ background: '#fff', color: '#1a1a1a', borderColor: '#fff' }}>
            Resume workout
          </Link>
        </section>
      ) : t && !t.done && !d.readiness.restDay ? (
        <section className="tr-card tr-card-dark tr-stack">
          <div className="tr-eyebrow">Today{t.isAlternate ? ' · moved session' : ''}{!t.template.isRequired ? ' · optional' : ''}</div>
          <div className="tr-h2" style={{ fontSize: '1.3rem' }}>{t.template.name}</div>
          <ul className="tr-list tr-small" style={{ color: 'rgba(255,255,255,0.85)' }}>
            {t.template.exercises.filter(e => !e.is_optional).map(e => (
              <li key={e.id} style={{ borderColor: 'rgba(255,255,255,0.12)', padding: '7px 0' }} className="tr-between">
                <span>{e.exercise_name}</span>
                <span className="tr-num" style={{ opacity: 0.7 }}>{e.target_sets} × {e.rep_min}–{e.rep_max}</span>
              </li>
            ))}
          </ul>
          <StartWhite templateId={t.template.id} label={`Start · ${d.readiness.label} day`} />
          {d.makeUp.length > 0 && <MakeUp items={d.makeUp} dark />}
        </section>
      ) : (
        <section className="tr-card tr-stack">
          <div className="tr-eyebrow">Today</div>
          <div className="tr-h2">{t?.done ? `${t.template.name} — done ✓` : d.readiness.restDay && t ? `${t.template.name} — excused` : 'Rest day'}</div>
          {d.makeUp.length > 0 && !t?.done && <MakeUp items={d.makeUp} />}
          <p className="tr-muted tr-small">
            {d.next ? <>Next: <strong>{d.next.template.name}</strong> on {DAY_NAMES[(new Date(`${d.next.date}T00:00:00Z`).getUTCDay() + 6) % 7]}.</> : 'Nothing else scheduled this week.'}
          </p>
          <Link href="/training/workout" className="tr-btn">Start a different workout</Link>
        </section>
      )}

      {d.reminders.length > 0 && (
        <section className="tr-stack">
          {d.reminders.map(r => <div key={r} className="tr-callout">{r} {r.startsWith('Log') && <Link href="/training/recovery">Check in →</Link>}</div>)}
        </section>
      )}

      {/* Next session preview + recommendations */}
      {d.focusTemplate && d.recs.length > 0 && (
        <section className="tr-stack">
          <div className="tr-between">
            <h2 className="tr-h2">{t && !t.done ? 'Today’s targets' : `Next: ${d.focusTemplate.name}`}</h2>
            {!(t && !t.done) && d.next && <span className="tr-muted tr-small">{formatDate(d.next.date)}</span>}
          </div>
          <div className="tr-card tr-card-flush">
            <ul className="tr-list">
              {d.recs.map(r => (
                <li key={r.exerciseId}>
                  <div className="tr-between">
                    <strong>{r.name}</strong>
                    <span className="tr-muted tr-small tr-num">{r.target}</span>
                  </div>
                  <div className="tr-small" style={{ marginTop: 2 }}>{r.rec.summary}</div>
                  {['possible_plateau', 'persistent_plateau', 'declining'].includes(r.rec.trend.status) && (
                    <div className={`tr-small tr-trend-${r.rec.trend.status}`} style={{ marginTop: 2 }}>
                      <span className="tr-dot" /> {r.rec.explanation.find(x => /plateau|Declining/.test(x))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Lower legs — primary goal, always one tap away */}
      {calves.length > 0 && (
        <section className="tr-stack">
          <div className="tr-between">
            <h2 className="tr-h2">Calves</h2>
            <Link href="/training/progress" className="tr-small tr-muted">All progress →</Link>
          </div>
          <div className="tr-grid-2">
            {calves.map(c => (
              <Link key={c.id} href={`/training/progress/${c.id}`} className="tr-card" style={{ textDecoration: 'none' }}>
                <div className="tr-small tr-muted">{c.name}</div>
                <div className="tr-stat-v" style={{ fontSize: '1.25rem' }}>{c.lastWeight !== null ? formatWeight(c.lastWeight, user.unit) : '—'}</div>
                <Sparkline values={c.spark.map(x => x.value)} label={`${c.name} estimated strength, last ${c.spark.length} sessions`} />
                <div className={`tr-small tr-trend-${c.trend}`}><span className="tr-dot" /> {c.sessions ? c.trendLabel : 'No sessions yet'}{c.changePct !== null ? ` · ${c.changePct > 0 ? '+' : ''}${c.changePct}%` : ''}</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {d.recentPRs.length > 0 && (
        <section className="tr-stack">
          <h2 className="tr-h2">Recent records</h2>
          <div className="tr-card tr-card-flush">
            <ul className="tr-list">
              {d.recentPRs.map((p, i) => (
                <li key={i} className="tr-between">
                  <span>{p.name}</span>
                  <span className="tr-small tr-num">
                    {p.kind === 'load' ? `${formatWeight(p.value, user.unit, p.isBodyweight)} working load` : `${p.value} reps @ ${formatWeight(p.weight ?? 0, user.unit, p.isBodyweight)}`}
                    <span className="tr-muted"> · {formatDate(p.date)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {otherPriority.length > 0 && (
        <section className="tr-stack">
          <h2 className="tr-h2">Main lifts</h2>
          <div className="tr-card tr-card-flush">
            <ul className="tr-list">
              {otherPriority.map(p => (
                <li key={p.id}>
                  <Link href={`/training/progress/${p.id}`} className="tr-list-link tr-between">
                    <span>{p.name}</span>
                    <span className="tr-small tr-num">
                      {formatWeight(p.lastWeight, user.unit, p.isBodyweight)} × {p.lastReps.join('/')}
                      <span className={`tr-trend-${p.trend}`}> · {p.trendLabel}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {d.recent.length > 0 && (
        <section className="tr-stack">
          <div className="tr-between">
            <h2 className="tr-h2">Recent sessions</h2>
            <Link href="/training/history" className="tr-small tr-muted">History →</Link>
          </div>
          <div className="tr-card tr-card-flush">
            <ul className="tr-list">
              {d.recent.map(s => (
                <li key={s.id}>
                  <Link href={`/training/workout/${s.id}`} className="tr-list-link tr-between">
                    <span>{s.name}</span>
                    <span className="tr-muted tr-small">{formatDate(s.session_date)} · {s.working_sets} sets</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      <p className="tr-muted tr-small" style={{ textAlign: 'center' }}>{d.program.name}</p>
    </div>
  )
}

function MakeUp({ items, dark = false }: { items: { id: string; name: string }[]; dark?: boolean }) {
  return (
    <div className="tr-stack" style={{ gap: 6 }}>
      <p className="tr-small" style={{ opacity: dark ? 0.75 : 1 }}>Missed earlier this week — make it up today instead:</p>
      <div className="tr-row tr-wrap">
        {items.map(m => <StartButton key={m.id} templateId={m.id} label={m.name} variant="default" size="sm" />)}
      </div>
    </div>
  )
}

function StartWhite({ templateId, label }: { templateId: string; label?: string }) {
  return (
    <div className="tr-start-white">
      <StartButton templateId={templateId} label={label} />
      <style>{`.tr-start-white .tr-btn-primary { background: #fff; color: #1a1a1a; border-color: #fff; }`}</style>
    </div>
  )
}
