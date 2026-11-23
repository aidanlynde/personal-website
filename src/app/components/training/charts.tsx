// Small, dependency-free visuals for reports and progress (server-renderable).
// Colours come from the --tr-viz-* tokens in training.css (validated palette:
// blue single-series, blue↔red diverging, one-hue blue ordinal ramp, status set).
import Link from 'next/link'

// ── Sparkline ───────────────────────────────────────────────────────────────

export function Sparkline({ values, label, height = 36 }: { values: number[]; label: string; height?: number }) {
  if (values.length < 2) return <div className="tr-spark-empty" style={{ height }} aria-hidden />
  const W = 320, H = height, pad = 5
  const lo = Math.min(...values), hi = Math.max(...values)
  const span = Math.max(hi - lo, hi * 0.04, 1e-6) // flat-ish series stays flat-looking
  const mid = (hi + lo) / 2
  const x = (i: number) => pad + (i / (values.length - 1)) * (W - pad * 2)
  const y = (v: number) => H / 2 - ((v - mid) / span) * (H - pad * 2)
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const last = values.length - 1
  return (
    <svg className="tr-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <path d={d} fill="none" stroke="var(--tr-viz-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(values[last])} r="4" fill="var(--tr-viz-1)" stroke="var(--tr-surface)" strokeWidth="1.5" />
    </svg>
  )
}

// ── Segment meter (e.g. 3 of 4 main sessions) ───────────────────────────────

export function SegMeter({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="tr-seg-meter" role="img" aria-label={`${label}: ${done} of ${total}`}>
      {Array.from({ length: Math.max(total, 1) }, (_, i) => <span key={i} data-on={i < done ? '' : undefined} />)}
    </div>
  )
}

// ── Horizontal magnitude bars ───────────────────────────────────────────────

export function HBars({ rows, unit }: { rows: { label: string; value: number; href?: string }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map(r => r.value))
  return (
    <div className="tr-hbars">
      {rows.map(r => (
        <div key={r.label} className="tr-hbar-row">
          <span className="tr-hbar-label">{r.href ? <Link href={r.href}>{r.label}</Link> : r.label}</span>
          <span className="tr-hbar-track"><span style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="tr-hbar-val">{r.value}{unit ? <span className="tr-muted"> {unit}</span> : null}</span>
        </div>
      ))}
    </div>
  )
}

// ── Diverging bars (% change, centred on zero) ──────────────────────────────

export function ChangeBars({ rows }: { rows: { id: string; label: string; pct: number | null; href?: string; priority?: boolean }[] }) {
  const shown = rows.filter(r => r.pct !== null) as { id: string; label: string; pct: number; href?: string; priority?: boolean }[]
  if (!shown.length) return null
  const max = Math.max(2, ...shown.map(r => Math.abs(r.pct)))
  return (
    <div className="tr-dbars" role="list">
      {shown.map(r => {
        const w = `${(Math.abs(r.pct) / max) * 50}%`
        const pos = r.pct >= 0
        return (
          <div key={r.id} className="tr-dbar-row" role="listitem" aria-label={`${r.label}: ${r.pct > 0 ? '+' : ''}${r.pct}%`}>
            <span className="tr-dbar-label">{r.href ? <Link href={r.href}>{r.label}</Link> : r.label}{r.priority ? <span className="tr-muted"> •</span> : null}</span>
            <span className="tr-dbar-track">
              <span className="tr-dbar-zero" />
              {r.pct !== 0 && <span className={pos ? 'tr-dbar-pos' : 'tr-dbar-neg'} style={pos ? { left: '50%', width: w } : { right: '50%', width: w }} />}
            </span>
            <span className="tr-dbar-val">{r.pct > 0 ? '+' : r.pct < 0 ? '−' : ''}{Math.abs(r.pct)}%</span>
          </div>
        )
      })}
    </div>
  )
}

// ── Status mix (trend distribution) ─────────────────────────────────────────

const STATUS = [
  { key: 'progressing', label: 'Progressing', icon: '↑' },
  { key: 'stable', label: 'Stable', icon: '→' },
  { key: 'possible_plateau', label: 'Possible plateau', icon: '≈' },
  { key: 'persistent_plateau', label: 'Plateau', icon: '=' },
  { key: 'declining', label: 'Declining', icon: '↓' },
] as const

export function TrendMix({ statuses }: { statuses: string[] }) {
  const counts = STATUS.map(s => ({ ...s, n: statuses.filter(x => x === s.key).length })).filter(s => s.n)
  const total = counts.reduce((a, s) => a + s.n, 0)
  if (!total) return null
  return (
    <div className="tr-stack" style={{ gap: 10 }}>
      <div className="tr-mix" role="img" aria-label={counts.map(c => `${c.n} ${c.label.toLowerCase()}`).join(', ')}>
        {counts.map(c => <span key={c.key} className={`tr-mix-${c.key}`} style={{ flexGrow: c.n }} />)}
      </div>
      <div className="tr-legend">
        {counts.map(c => (
          <span key={c.key}><i className={`tr-mix-${c.key}`} aria-hidden />{c.icon} {c.label} <strong className="tr-num">{c.n}</strong></span>
        ))}
      </div>
    </div>
  )
}

// ── Distribution bars (sleep / energy / soreness tallies) ──────────────────

const LEVELS: Record<'sleep' | 'energy' | 'soreness', { key: string; label: string }[]> = {
  // Ordered worst → best so darker always means "better".
  sleep: [{ key: 'poor', label: 'Poor' }, { key: 'okay', label: 'Okay' }, { key: 'good', label: 'Good' }],
  energy: [{ key: 'low', label: 'Low' }, { key: 'normal', label: 'Normal' }, { key: 'high', label: 'High' }],
  soreness: [{ key: 'high', label: 'High' }, { key: 'moderate', label: 'Moderate' }, { key: 'low', label: 'Low' }],
}

export function RecoveryMix({ tallies }: { tallies: Record<'sleep' | 'energy' | 'soreness', Record<string, number>> }) {
  return (
    <div className="tr-stack" style={{ gap: 12 }}>
      {(Object.keys(LEVELS) as (keyof typeof LEVELS)[]).map(k => {
        const parts = LEVELS[k].map((l, i) => ({ ...l, step: i + 1, n: tallies[k][l.key] ?? 0 }))
        const total = parts.reduce((a, p) => a + p.n, 0)
        return (
          <div key={k} className="tr-rmix-row">
            <span className="tr-rmix-label">{k}</span>
            {total ? (
              <span className="tr-rmix-bar" role="img" aria-label={`${k}: ${parts.filter(p => p.n).map(p => `${p.n} ${p.label.toLowerCase()}`).join(', ')}`}>
                {parts.filter(p => p.n).map(p => (
                  <span key={p.key} className={`tr-lvl-${p.step}`} style={{ flexGrow: p.n }}>{p.n > 0 && `${p.label} ${p.n}`}</span>
                ))}
              </span>
            ) : <span className="tr-muted tr-small">—</span>}
          </div>
        )
      })}
      <p className="tr-muted tr-small">Darker = better. Counts are check-ins.</p>
    </div>
  )
}
