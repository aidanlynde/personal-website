'use client'

import { useEffect, useState } from 'react'

export interface RecoveryValue {
  recovery: {
    energy: 'low' | 'normal' | 'high' | null
    sleep: 'poor' | 'okay' | 'good' | null
    soreness: 'low' | 'moderate' | 'high' | null
    painNote: string | null
    cooldown: boolean
    stretching: boolean
    hydration: boolean
    meal: boolean
  }
  sauna: { completed: boolean; durationMinutes: number | null; notes: string | null } | null
}

export const EMPTY_RECOVERY: RecoveryValue = {
  recovery: { energy: null, sleep: null, soreness: null, painNote: null, cooldown: false, stretching: false, hydration: false, meal: false },
  sauna: null,
}

function Seg<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T | null; onChange: (v: T | null) => void }) {
  return (
    <div className="tr-between" style={{ flexWrap: 'wrap' }}>
      <span className="tr-small" style={{ fontWeight: 600 }}>{label}</span>
      <div className="tr-seg" role="group" aria-label={label}>
        {options.map(o => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(value === o ? null : o)}>{o}</button>
        ))}
      </div>
    </div>
  )
}

/** Optional post-workout recovery: checklist, sauna and a few-tap check-in. Nothing is required. */
export default function RecoveryForm({ date, initial, onChange, compact = false }: {
  date: string; initial?: RecoveryValue | null; onChange: (v: RecoveryValue) => void; compact?: boolean
}) {
  const [v, setV] = useState<RecoveryValue>(initial ?? EMPTY_RECOVERY)
  const [checkIn, setCheckIn] = useState(!compact || Boolean(initial?.recovery.energy || initial?.recovery.sleep))
  useEffect(() => { onChange(v) }, [v]) // eslint-disable-line react-hooks/exhaustive-deps

  const r = v.recovery
  const setR = (patch: Partial<RecoveryValue['recovery']>) => setV(x => ({ ...x, recovery: { ...x.recovery, ...patch } }))
  const sauna = v.sauna

  return (
    <div className="tr-stack" data-date={date}>
      <div className="tr-card" style={{ padding: '6px 14px' }}>
        <div className="tr-eyebrow" style={{ marginTop: 8 }}>Recovery checklist</div>
        {([['cooldown', 'Cooldown'], ['stretching', 'Stretching (10–15 min)'], ['hydration', 'Hydration'], ['meal', 'Meal / recovery food']] as const).map(([k, label]) => (
          <label key={k} className="tr-check">
            <input type="checkbox" checked={r[k]} onChange={e => setR({ [k]: e.target.checked })} />
            {label}
          </label>
        ))}
      </div>

      <div className="tr-card tr-stack" style={{ gap: 8 }}>
        <label className="tr-check" style={{ minHeight: 32 }}>
          <input type="checkbox" checked={Boolean(sauna?.completed)}
            onChange={e => setV(x => ({ ...x, sauna: e.target.checked ? { completed: true, durationMinutes: x.sauna?.durationMinutes ?? 12, notes: x.sauna?.notes ?? null } : null }))} />
          <span><strong>Sauna</strong> <span className="tr-muted tr-small">(optional)</span></span>
        </label>
        {sauna?.completed && (
          <>
            <div className="tr-between">
              <span className="tr-small">Minutes</span>
              <div className="tr-row">
                <button type="button" className="tr-btn tr-btn-sm" aria-label="Fewer minutes"
                  onClick={() => setV(x => ({ ...x, sauna: { ...x.sauna!, durationMinutes: Math.max(1, (x.sauna!.durationMinutes ?? 12) - 1) } }))}>−</button>
                <span className="tr-stat-v tr-num" style={{ fontSize: '1.2rem', minWidth: 34, textAlign: 'center' }}>{sauna.durationMinutes}</span>
                <button type="button" className="tr-btn tr-btn-sm" aria-label="More minutes"
                  onClick={() => setV(x => ({ ...x, sauna: { ...x.sauna!, durationMinutes: Math.min(60, (x.sauna!.durationMinutes ?? 12) + 1) } }))}>+</button>
              </div>
            </div>
            <input className="tr-input" placeholder="Sauna notes (optional)" value={sauna.notes ?? ''}
              onChange={e => setV(x => ({ ...x, sauna: { ...x.sauna!, notes: e.target.value || null } }))} />
          </>
        )}
        <p className="tr-muted tr-small">
          ~10–15 min is a sensible default if you&apos;re used to it; go shorter after hard sessions or in the heat.
          Hydrate, avoid excessive heat exposure, and get out if you feel dizzy or unwell. Sauna is for recovery and
          relaxation — it doesn&apos;t directly build muscle, and it never affects your adherence or progression.
        </p>
      </div>

      {checkIn ? (
        <div className="tr-card tr-stack" style={{ gap: 10 }}>
          <div className="tr-eyebrow">Check-in (optional)</div>
          <Seg label="Energy" options={['low', 'normal', 'high'] as const} value={r.energy} onChange={energy => setR({ energy })} />
          <Seg label="Sleep" options={['poor', 'okay', 'good'] as const} value={r.sleep} onChange={sleep => setR({ sleep })} />
          <Seg label="Soreness" options={['low', 'moderate', 'high'] as const} value={r.soreness} onChange={soreness => setR({ soreness })} />
          <input className="tr-input" placeholder="Pain or technique concern (optional)" value={r.painNote ?? ''}
            onChange={e => setR({ painNote: e.target.value || null })} />
          <p className="tr-muted tr-small">Used as context for recommendations — not as proof of a cause.</p>
        </div>
      ) : (
        <button type="button" className="tr-link-btn" onClick={() => setCheckIn(true)}>+ Quick check-in (energy, sleep, soreness)</button>
      )}
    </div>
  )
}
