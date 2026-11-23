import Link from 'next/link'
import { addDays, addMonths, formatDate, weekStart } from '@training/dates'
import type { getMonthlyReport, getWeeklyReport } from '@training/repo/analytics'
import type { TrainingUser } from '@training/user'
import { formatWeight } from '@training/units'
import { backend } from '@/lib/training/server'
import { ChangeBars, HBars, RecoveryMix, SegMeter, TrendMix } from '@/app/components/training/charts'
import DayGrid from '@/app/components/training/DayGrid'
import WeekColumns from '@/app/components/training/WeekColumns'

type ReportData = { user: TrainingUser; today: string; date: string; kind: 'weekly' | 'monthly'
  weekly?: Awaited<ReturnType<typeof getWeeklyReport>>; monthly?: Awaited<ReturnType<typeof getMonthlyReport>> }

export const metadata = { title: 'Reports' }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="tr-stack" style={{ gap: 8 }}>
      <h2 className="tr-h2">{title}</h2>
      <div className="tr-card">{children}</div>
    </section>
  )
}

function RecoveryBlock({ r, showMix }: { r: { checkIns: number; sleep: Record<string, number>; energy: Record<string, number>; soreness: Record<string, number>; saunaSessions: number; saunaMinutes: number; painNotes: { date: string; note: string }[] }; showMix: boolean }) {
  if (!r.checkIns && !r.saunaSessions) return <p className="tr-muted tr-small">No recovery logged.</p>
  return (
    <div className="tr-stack" style={{ gap: 12 }}>
      <div className="tr-stats">
        <div className="tr-stat"><span className="tr-stat-v">{r.checkIns}</span><span className="tr-stat-l">Check-ins</span></div>
        <div className="tr-stat"><span className="tr-stat-v">{r.saunaSessions}</span><span className="tr-stat-l">Sauna{r.saunaMinutes ? ` · ${r.saunaMinutes} min` : ''}</span></div>
      </div>
      {showMix && r.checkIns > 0 && <RecoveryMix tallies={{ sleep: r.sleep, energy: r.energy, soreness: r.soreness }} />}
      {r.painNotes.map(p => <p key={p.date} className="tr-small tr-muted">{formatDate(p.date)}: {p.note}</p>)}
      <p className="tr-muted tr-small">Recovery notes are context, not proof of a cause.</p>
    </div>
  )
}

export default async function ReportsPage({ searchParams }: { searchParams: { kind?: string; date?: string } }) {
  const kind = searchParams.kind === 'monthly' ? 'monthly' : 'weekly'
  const qs = new URLSearchParams({ kind })
  if (searchParams.date && DATE_RE.test(searchParams.date)) qs.set('date', searchParams.date)
  const data = await backend<ReportData>(`/pages/report?${qs}`)
  const { today, date } = data
  const unit = data.user.unit

  const nav = kind === 'weekly'
    ? { prev: addDays(weekStart(date), -7), next: addDays(weekStart(date), 7), canNext: addDays(weekStart(date), 7) <= today }
    : { prev: addMonths(date, -1), next: addMonths(date, 1), canNext: addMonths(date, 1) <= today }

  const header = (title: string) => (
    <div className="tr-stack" style={{ gap: 8 }}>
      <div className="tr-between">
        <div className="tr-seg" role="group" aria-label="Report type">
          <Link href="/training/progress/reports?kind=weekly" aria-current={kind === 'weekly' ? 'page' : undefined}>Weekly</Link>
          <Link href="/training/progress/reports?kind=monthly" aria-current={kind === 'monthly' ? 'page' : undefined}>Monthly</Link>
        </div>
        <div className="tr-row">
          <Link className="tr-btn tr-btn-sm" href={`/training/progress/reports?kind=${kind}&date=${nav.prev}`} aria-label="Previous period">←</Link>
          {nav.canNext && <Link className="tr-btn tr-btn-sm" href={`/training/progress/reports?kind=${kind}&date=${nav.next}`} aria-label="Next period">→</Link>}
        </div>
      </div>
      <h1 className="tr-h1">{title}</h1>
    </div>
  )

  if (kind === 'weekly') {
    const r = data.weekly!
    const records = r.prs.filter(p => p.kind !== 'e1rm')
    return (
      <div className="tr-stack-lg">
        {header(`Week of ${formatDate(r.start, { month: 'long', day: 'numeric' })}`)}
        <div className="tr-card tr-stack" style={{ gap: 14 }}>
          <div className="tr-between">
            <div className="tr-stat">
              <span className="tr-stat-v">{r.adherence.completedRequired}<span className="tr-muted" style={{ fontSize: '1rem' }}> / {r.adherence.planned}</span></span>
              <span className="tr-stat-l">Main sessions</span>
            </div>
            <div className="tr-row" style={{ gap: 18 }}>
              <div className="tr-stat" style={{ alignItems: 'flex-end' }}><span className="tr-stat-v">{r.workingSets}</span><span className="tr-stat-l">Sets</span></div>
              <div className="tr-stat" style={{ alignItems: 'flex-end' }}><span className="tr-stat-v">{records.length}</span><span className="tr-stat-l">Records</span></div>
            </div>
          </div>
          <SegMeter done={r.adherence.completedRequired} total={r.adherence.planned} label="Main sessions" />
          <DayGrid days={r.days} today={today} mode="week" />
        </div>
        <Section title="Focus for next week">
          <ul className="tr-small" style={{ margin: 0, paddingLeft: 18 }}>{r.focus.map(f => <li key={f} style={{ margin: '4px 0' }}>{f}</li>)}</ul>
          {!r.focus.length && <p className="tr-muted tr-small">Nothing logged this week.</p>}
        </Section>
        <Section title="vs. last session">
          {r.changes.length
            ? <ChangeBars rows={r.changes.map(c => ({ id: c.exerciseId, label: c.name, pct: c.changePct, priority: c.isPriority, href: `/training/progress/${c.exerciseId}` }))} />
            : <p className="tr-muted tr-small">Nothing to compare yet — each lift needs an earlier session.</p>}
          {r.changes.length > 0 && <p className="tr-muted tr-small" style={{ marginTop: 10 }}>Change in estimated strength vs. the previous session of each lift. One session isn&apos;t a trend.</p>}
        </Section>
        {r.volumeByMuscle.length > 0 && (
          <Section title="Working sets by muscle">
            <HBars rows={r.volumeByMuscle.map(v => ({ label: v.muscle, value: v.sets }))} />
          </Section>
        )}
        {(records.length > 0 || r.flagged.length > 0) && (
          <Section title="Records & flags">
            <div className="tr-stack" style={{ gap: 6 }}>
              {records.map((p, i) => <p key={i} className="tr-small"><span className="tr-pill">PR</span> <strong>{p.name}</strong> — {p.kind === 'load' ? `${formatWeight(p.value, unit, p.isBodyweight)} working load` : `${p.value} reps @ ${formatWeight(p.weight ?? 0, unit, p.isBodyweight)}`}</p>)}
              {r.flagged.map(f => <p key={f.exerciseId} className={`tr-small tr-trend-${f.status}`}><span className="tr-dot" /> {f.name}: {f.label}</p>)}
            </div>
          </Section>
        )}
        <Section title="Recovery"><RecoveryBlock r={r.recovery} showMix={false} /></Section>
      </div>
    )
  }

  const r = data.monthly!
  const records = r.prs.filter(p => p.kind !== 'e1rm')
  return (
    <div className="tr-stack-lg">
      {header(formatDate(r.month, { month: 'long', year: 'numeric' }))}
      <p className="tr-muted tr-small" style={{ marginTop: -12 }}>Weeks of {formatDate(r.start, { month: 'short', day: 'numeric' })} – {formatDate(r.end, { month: 'short', day: 'numeric' })}</p>
      <div className="tr-card tr-stack" style={{ gap: 14 }}>
        <div className="tr-between">
          <div className="tr-stat">
            <span className="tr-stat-v">{r.consistency.pct ?? '—'}{r.consistency.pct !== null ? '%' : ''}</span>
            <span className="tr-stat-l">Consistency · {r.consistency.completed}/{r.consistency.planned} main</span>
          </div>
          <div className="tr-row" style={{ gap: 18 }}>
            <div className="tr-stat" style={{ alignItems: 'flex-end' }}><span className="tr-stat-v">{r.weeks.reduce((a, w) => a + w.sets, 0)}</span><span className="tr-stat-l">Sets</span></div>
            <div className="tr-stat" style={{ alignItems: 'flex-end' }}><span className="tr-stat-v">{records.length}</span><span className="tr-stat-l">Records</span></div>
          </div>
        </div>
        <DayGrid days={r.days} today={today} mode="month" />
      </div>
      <Section title="Weekly working sets">
        <WeekColumns weeks={r.weeks.map(w => ({ ...w, current: w.start <= today && today <= addDays(w.start, 6) }))} />
      </Section>
      <Section title="Strength change this month">
        {r.progression.some(p => p.changePct !== null)
          ? <ChangeBars rows={[...r.progression].sort((a, b) => (b.changePct ?? -Infinity) - (a.changePct ?? -Infinity)).map(p => ({ id: p.exerciseId, label: p.name, pct: p.changePct, priority: p.isPriority, href: `/training/progress/${p.exerciseId}` }))} />
          : <p className="tr-muted tr-small">Needs at least two sessions of a lift.</p>}
        <details className="tr-details" style={{ marginTop: 12 }}>
          <summary className="tr-small">Loads table</summary>
          <div className="tr-table-wrap" style={{ margin: '8px -16px -8px' }}>
            <table className="tr-table">
              <thead><tr><th>Exercise</th><th>Load</th><th>Est. strength</th></tr></thead>
              <tbody>
                {r.progression.map(p => (
                  <tr key={p.exerciseId}>
                    <td><Link href={`/training/progress/${p.exerciseId}`}>{p.name}</Link>{p.isPriority ? ' •' : ''}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{p.startWeight === p.endWeight ? formatWeight(p.endWeight, unit, p.isBodyweight) : `${p.isBodyweight ? formatWeight(p.startWeight, unit, true) : p.startWeight} → ${formatWeight(p.endWeight, unit, p.isBodyweight)}`}</td>
                    <td>{p.changePct === null ? '—' : `${p.changePct > 0 ? '+' : ''}${p.changePct}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <p className="tr-muted tr-small" style={{ marginTop: 10 }}>Estimated strength vs. the last session before this month (• = priority lift). Estimates, not tested maxes.</p>
      </Section>
      <Section title="Trends">
        {r.trends.some(t => t.status !== 'insufficient_data') ? (
          <div className="tr-stack" style={{ gap: 12 }}>
            <TrendMix statuses={r.trends.map(t => t.status)} />
            {r.trends.filter(t => ['possible_plateau', 'persistent_plateau', 'declining'].includes(t.status)).map(t => (
              <p key={t.exerciseId} className={`tr-small tr-trend-${t.status}`}><span className="tr-dot" /> {t.name}: {t.label}</p>
            ))}
          </div>
        ) : <p className="tr-muted tr-small">Trends appear after 3+ comparable sessions.</p>}
      </Section>
      <Section title="Next block">
        <ul className="tr-small" style={{ margin: 0, paddingLeft: 18 }}>{r.nextBlock.map(f => <li key={f} style={{ margin: '4px 0' }}>{f}</li>)}</ul>
        {!r.nextBlock.length && <p className="tr-muted tr-small">Not enough data yet.</p>}
      </Section>
      <Section title="Recovery"><RecoveryBlock r={r.recovery} showMix /></Section>
    </div>
  )
}
