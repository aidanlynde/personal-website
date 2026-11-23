'use client'

// Week strip / month calendar of training days + recovery. Tap a day to see its details
// (the mobile stand-in for a hover tooltip).
import { useState } from 'react'
import type { DayCell } from '@training/analytics'
import { formatDate } from '@training/dates'

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const GOOD: Record<string, Record<string, number>> = {
  sleep: { poor: 1, okay: 2, good: 3 },
  energy: { low: 1, normal: 2, high: 3 },
  soreness: { high: 1, moderate: 2, low: 3 },
}

function describe(d: DayCell) {
  const parts: string[] = []
  parts.push(d.sessions.length ? d.sessions.map(s => s.name).join(' + ') + (d.sets ? ` · ${d.sets} sets` : '') : 'No training')
  const rec = (['sleep', 'energy', 'soreness'] as const).filter(k => d[k]).map(k => `${k} ${d[k]}`)
  if (rec.length) parts.push(rec.join(', '))
  if (d.sauna) parts.push('sauna')
  return parts.join(' · ')
}

/** Seven-column grid; the week view adds sleep / energy / soreness rows under the training row. */
export default function DayGrid({ days, today, mode }: { days: DayCell[]; today: string; mode: 'week' | 'month' }) {
  const [sel, setSel] = useState<string | null>(null)
  const picked = days.find(d => d.date === sel)
  const maxSets = Math.max(1, ...days.map(d => d.sets))

  const trainCell = (d: DayCell) => {
    const future = d.date > today
    const lvl = d.sets ? Math.min(3, Math.ceil((d.sets / maxSets) * 3)) : 0
    const required = d.sessions.some(s => s.required)
    return (
      <button key={d.date} type="button" className={`tr-day ${future ? 'tr-day-future' : ''} ${sel === d.date ? 'tr-day-sel' : ''}`}
        data-lvl={d.sessions.length ? Math.max(lvl, 1) : 0} aria-pressed={sel === d.date}
        aria-label={`${formatDate(d.date, { weekday: 'long', month: 'short', day: 'numeric' })}: ${describe(d)}`}
        onClick={() => setSel(s => (s === d.date ? null : d.date))}>
        <span className="tr-day-n">{Number(d.date.slice(8))}</span>
        {d.sessions.length > 0 && !required && <span className="tr-day-opt" aria-hidden>opt</span>}
        {d.sauna && <span className="tr-day-sauna" aria-hidden />}
      </button>
    )
  }

  return (
    <div className="tr-stack" style={{ gap: 10 }}>
      <div className={`tr-daygrid ${mode === 'week' ? 'tr-daygrid-labeled' : ''}`}>
        {mode === 'week' && <span />}
        {DOW.map((x, i) => <span key={i} className="tr-daygrid-h">{x}</span>)}
        {mode === 'week' && <span className="tr-daygrid-rowlabel">Training</span>}
        {days.map(trainCell)}
        {mode === 'week' && (['sleep', 'energy', 'soreness'] as const).flatMap(k => [
          <span key={k} className="tr-daygrid-rowlabel">{k}</span>,
          ...days.map(d => (
            <span key={`${k}${d.date}`} className={`tr-rec-cell ${d[k] ? `tr-lvl-${GOOD[k][d[k]!]}` : 'tr-lvl-0'}`} aria-hidden />
          )),
        ])}
      </div>
      <div className="tr-legend">
        <span><i className="tr-lvl-2" aria-hidden />Trained (darker = more sets)</span>
        <span><i className="tr-legend-sauna" aria-hidden />Sauna</span>
        {mode === 'week' && <span><i className="tr-lvl-3" aria-hidden />Recovery: darker = better</span>}
      </div>
      <p className="tr-small" aria-live="polite" style={{ minHeight: '1.3em' }}>
        {picked ? <><strong>{formatDate(picked.date, { weekday: 'short', month: 'short', day: 'numeric' })}</strong> — {describe(picked)}</> : <span className="tr-muted">Tap a day for details.</span>}
      </p>
    </div>
  )
}
