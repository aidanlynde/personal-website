'use client'

// Daily readiness check-in on the dashboard: one tap for how you feel, which picks the
// day mode (Push / Normal / Build reps / Hold / Light) that shapes today's targets.
// Also where a deliberate rest day is logged, with its reason.
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { TodayReadiness } from '@training/repo/readiness'
import type { DayMode, Readiness, RestReason } from '@training/progression'
import { api } from './client'

const READINESS: { value: Readiness; label: string; sub: string }[] = [
  { value: 'fresh', label: 'Fresh', sub: 'Slept well, ready to push' },
  { value: 'normal', label: 'Normal', sub: 'Nothing special' },
  { value: 'rundown', label: 'Run down', sub: 'Tired, sore or off' },
]

const MODES: { value: DayMode; label: string }[] = [
  { value: 'push', label: 'Push' },
  { value: 'normal', label: 'Normal' },
  { value: 'reps', label: 'Reps' },
  { value: 'hold', label: 'Hold' },
  { value: 'light', label: 'Light' },
]

const REASONS: { value: RestReason; label: string }[] = [
  { value: 'pain', label: 'Pain / tweak' },
  { value: 'sick', label: 'Sick' },
  { value: 'tired', label: 'Run down' },
  { value: 'busy', label: 'Busy' },
  { value: 'planned', label: 'Planned rest' },
]

const REASON_LABEL = Object.fromEntries(REASONS.map(r => [r.value, r.label])) as Record<RestReason, string>

export default function TodayCheckin({ initial }: { initial: TodayReadiness }) {
  const router = useRouter()
  const [r, setR] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(!initial.checkedIn && !initial.restDay)
  const [painOpen, setPainOpen] = useState(Boolean(initial.painNote))
  const [pain, setPain] = useState(initial.painNote ?? '')
  const [resting, setResting] = useState(false)
  const [reason, setReason] = useState<RestReason | null>(null)
  const [note, setNote] = useState('')

  async function send(url: string, method: 'PUT' | 'DELETE', body?: unknown) {
    setBusy(true)
    setError('')
    try {
      const next = await api<TodayReadiness>(url, { method, body })
      setR(next)
      router.refresh() // today's targets follow the new mode
      return next
    } catch (e) {
      setError((e as Error).message)
      return null
    } finally {
      setBusy(false)
    }
  }

  const checkIn = async (readiness: Readiness) => {
    // A fresh check-in clears any earlier manual mode pick so the suggestion applies.
    const next = await send('/api/training/checkin', 'PUT', { readiness, painNote: painOpen && pain.trim() ? pain.trim() : null, dayMode: null })
    if (next) setEditing(false)
  }
  const pickMode = (dayMode: DayMode) => send('/api/training/checkin', 'PUT', { dayMode: dayMode === r.suggestedMode ? null : dayMode })
  const rest = async () => {
    if (!reason) return
    const next = await send(`/api/training/rest-days/${r.date}`, 'PUT', { reason, note: note.trim() || null })
    if (next) { setResting(false); setEditing(false) }
  }
  const undoRest = () => send(`/api/training/rest-days/${r.date}`, 'DELETE')

  // ── Rest day logged ──
  if (r.restDay) {
    return (
      <section className="tr-card tr-stack" style={{ gap: 8 }}>
        <div className="tr-eyebrow">Today · rest day</div>
        <div className="tr-h2">Resting — {REASON_LABEL[r.restDay.reason]}</div>
        {r.restDay.note && <p className="tr-small">{r.restDay.note}</p>}
        <p className="tr-muted tr-small">
          Logged as deliberate rest — it doesn’t count as a missed session.
          {r.restDay.reason === 'pain' ? ' Your next session starts on a Light day to ease back in.'
            : r.restDay.reason === 'sick' ? ' Your next session repeats your last numbers.'
              : ' Rest counts too: your next session can push.'}
        </p>
        <button className="tr-link-btn" style={{ alignSelf: 'flex-start' }} onClick={undoRest} disabled={busy}>Undo rest day</button>
        {error && <p className="tr-error" role="alert">{error}</p>}
      </section>
    )
  }

  // ── Rest-day form ──
  if (resting) {
    return (
      <section className="tr-card tr-stack" style={{ gap: 10 }}>
        <div className="tr-between">
          <div className="tr-eyebrow">Rest today</div>
          <button className="tr-btn tr-btn-sm tr-btn-ghost" onClick={() => setResting(false)}>Back</button>
        </div>
        <div className="tr-row tr-wrap" style={{ gap: 6 }}>
          {REASONS.map(x => (
            <button key={x.value} className="tr-btn tr-btn-sm" aria-pressed={reason === x.value}
              style={reason === x.value ? { background: 'var(--tr-accent)', color: '#fff', borderColor: 'var(--tr-accent)' } : undefined}
              onClick={() => setReason(x.value)}>{x.label}</button>
          ))}
        </div>
        <input className="tr-input" placeholder="What’s going on? (optional — e.g. neck feels pinched)" value={note}
          onChange={e => setNote(e.target.value)} aria-label="Rest day note" />
        <button className="tr-btn tr-btn-primary tr-btn-block" disabled={!reason || busy} onClick={rest}>
          {busy ? 'Saving…' : 'Log rest day'}
        </button>
        {error && <p className="tr-error" role="alert">{error}</p>}
      </section>
    )
  }

  // ── Check-in ──
  if (editing) {
    return (
      <section className="tr-card tr-stack" style={{ gap: 10 }}>
        <div className="tr-between">
          <div className="tr-eyebrow">How do you feel today?</div>
          {r.checkedIn && <button className="tr-btn tr-btn-sm tr-btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
        </div>
        <div className="tr-ready-grid">
          {READINESS.map(x => (
            <button key={x.value} className="tr-ready" aria-pressed={r.readiness === x.value} disabled={busy} onClick={() => checkIn(x.value)}>
              <strong>{x.label}</strong>
              <span>{x.sub}</span>
            </button>
          ))}
        </div>
        {painOpen ? (
          <input className="tr-input" placeholder="What hurts? (e.g. neck, left knee)" value={pain} onChange={e => setPain(e.target.value)}
            aria-label="What hurts" autoFocus={!initial.painNote} />
        ) : null}
        <div className="tr-row tr-wrap" style={{ gap: 14 }}>
          <button className="tr-link-btn" onClick={() => setPainOpen(o => !o)}>{painOpen ? 'Nothing hurts' : 'Something hurts'}</button>
          <button className="tr-link-btn" onClick={() => setResting(true)}>Rest today instead</button>
        </div>
        {painOpen && <p className="tr-muted tr-small">Pick how you feel above to save. Something hurting makes today a Light day.</p>}
        {error && <p className="tr-error" role="alert">{error}</p>}
      </section>
    )
  }

  // ── Checked in: today's mode ──
  return (
    <section className="tr-card tr-stack" style={{ gap: 8 }}>
      <div className="tr-between">
        <div className="tr-eyebrow">Today · {READINESS.find(x => x.value === r.readiness)?.label ?? 'Checked in'}{r.painNote ? ` · ${r.painNote}` : ''}</div>
        <button className="tr-link-btn tr-small" onClick={() => setEditing(true)}>Change</button>
      </div>
      <div className="tr-seg tr-mode-seg" role="group" aria-label="Day mode">
        {MODES.map(m => (
          <button key={m.value} aria-pressed={r.mode === m.value} disabled={busy} onClick={() => pickMode(m.value)}>{m.label}</button>
        ))}
      </div>
      <p className="tr-small"><strong>{r.label} day.</strong> {r.blurb}</p>
      <p className="tr-muted tr-small">{r.overridden ? `Your pick — suggested was ${MODES.find(m => m.value === r.suggestedMode)?.label}. ` : ''}{r.why}</p>
      <button className="tr-link-btn tr-small" style={{ alignSelf: 'flex-start' }} onClick={() => setResting(true)}>Rest today instead</button>
      {error && <p className="tr-error" role="alert">{error}</p>}
    </section>
  )
}
