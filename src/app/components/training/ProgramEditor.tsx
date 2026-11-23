'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { ExerciseRow, ProgramRow, TemplateExerciseRow, TemplateRow } from '@training/repo/program'
import { DAY_NAMES } from '@training/dates'
import { api } from './client'

type Exercise = ExerciseRow & { substituteIds: string[] }
interface ProgramSummary { id: string; name: string; isActive: boolean; startedOn: string | null; endedOn: string | null; version: number }

// Edits save immediately (on change for toggles/selects, on blur for text) — no save buttons.
function useSaver() {
  const router = useRouter()
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [error, setError] = useState('')
  async function save(url: string, body: unknown, method: 'PATCH' | 'POST' | 'DELETE' = 'PATCH', refresh = false) {
    setStatus('saving')
    setError('')
    try {
      const res = await api<{ id?: string }>(url, { method, body: method === 'DELETE' ? undefined : body })
      setStatus('saved')
      if (refresh) router.refresh()
      return res
    } catch (e) {
      setStatus('error')
      setError((e as Error).message)
      return null
    }
  }
  return { save, status, error, refresh: () => router.refresh() }
}

type Saver = ReturnType<typeof useSaver>

function TextField({ label, value, onSave, multiline, type = 'text', placeholder }: {
  label: string; value: string | number | null; onSave: (v: string) => void; multiline?: boolean; type?: string; placeholder?: string
}) {
  const [v, setV] = useState(value === null ? '' : String(value))
  const commit = () => { if (v !== (value === null ? '' : String(value))) onSave(v) }
  return (
    <label className="tr-field">
      <span className="tr-label">{label}</span>
      {multiline
        ? <textarea className="tr-textarea" value={v} placeholder={placeholder} onChange={e => setV(e.target.value)} onBlur={commit} />
        : <input className="tr-input" type={type} inputMode={type === 'number' ? 'decimal' : undefined} value={v} placeholder={placeholder}
            onChange={e => setV(e.target.value)} onBlur={commit} />}
    </label>
  )
}

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="tr-field">
      <span className="tr-label">{label}</span>
      <select className="tr-select" value={value} onChange={e => onChange(e.target.value as T)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

const DAY_OPTIONS = [{ value: '', label: 'Any day' }, ...DAY_NAMES.map((d, i) => ({ value: String(i), label: d }))]

export default function ProgramEditor({ program, programs, templates, exercises }: {
  program: ProgramRow | null; programs: ProgramSummary[]; templates: TemplateRow[]; exercises: Exercise[]
}) {
  const saver = useSaver()
  const [tab, setTab] = useState<'workouts' | 'exercises' | 'blocks'>('workouts')

  return (
    <div className="tr-stack-lg">
      <div className="tr-between">
        <h1 className="tr-h1">Program</h1>
        <span className={`tr-sync ${saver.status === 'error' ? 'tr-sync-error' : ''}`} aria-live="polite">
          {saver.status === 'saving' ? 'Saving…' : saver.status === 'saved' ? 'Saved' : saver.status === 'error' ? saver.error : ''}
        </span>
      </div>
      <div className="tr-seg" role="group" aria-label="Editor section">
        {(['workouts', 'exercises', 'blocks'] as const).map(t => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t === 'workouts' ? 'Workouts' : t === 'exercises' ? 'Exercises' : 'Blocks'}
          </button>
        ))}
      </div>

      {!program && tab !== 'blocks' && <div className="tr-card tr-muted">No active program. Activate one under Blocks.</div>}
      {program && tab === 'workouts' && <Workouts program={program} templates={templates} exercises={exercises} saver={saver} />}
      {tab === 'exercises' && <Exercises exercises={exercises} saver={saver} />}
      {tab === 'blocks' && <Blocks program={program} programs={programs} saver={saver} />}
    </div>
  )
}

// ── Workouts ────────────────────────────────────────────────────────────────

function Workouts({ program, templates, exercises, saver }: { program: ProgramRow; templates: TemplateRow[]; exercises: Exercise[]; saver: Saver }) {
  const [open, setOpen] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  return (
    <div className="tr-stack">
      <div className="tr-card tr-stack">
        <TextField label="Program name" value={program.name} onSave={name => saver.save(`/api/training/programs/${program.id}`, { name }, 'PATCH', true)} />
        <TextField label="General rules" multiline value={program.guidelines} onSave={guidelines => saver.save(`/api/training/programs/${program.id}`, { guidelines })} />
      </div>

      {templates.map(t => (
        <div key={t.id} className="tr-card tr-stack">
          <button className="tr-between" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}
            onClick={() => setOpen(o => (o === t.id ? null : t.id))} aria-expanded={open === t.id}>
            <div>
              <div className="tr-eyebrow">{t.dayOfWeek !== null ? DAY_NAMES[t.dayOfWeek] : 'Any day'}{!t.isRequired ? ' · optional' : ''}</div>
              <div className="tr-h2">{t.name}</div>
              <div className="tr-small tr-muted">{t.exercises.length} exercises</div>
            </div>
            <span className="tr-muted">{open === t.id ? '−' : '+'}</span>
          </button>
          {open === t.id && <TemplateEditor t={t} exercises={exercises} saver={saver} />}
        </div>
      ))}

      <div className="tr-card tr-row">
        <input className="tr-input" placeholder="New workout name" value={newName} onChange={e => setNewName(e.target.value)} aria-label="New workout name" />
        <button className="tr-btn" disabled={!newName.trim()} onClick={async () => {
          const r = await saver.save('/api/training/templates', { programId: program.id, name: newName.trim(), dayOfWeek: null }, 'POST', true)
          if (r) setNewName('')
        }}>Add</button>
      </div>
    </div>
  )
}

function TemplateEditor({ t, exercises, saver }: { t: TemplateRow; exercises: Exercise[]; saver: Saver }) {
  const url = `/api/training/templates/${t.id}`
  const [order, setOrder] = useState(t.exercises.map(e => e.id))
  const [adding, setAdding] = useState('')
  const [archiveArmed, setArchiveArmed] = useState(false)
  const slots = order.map(id => t.exercises.find(e => e.id === id)).filter((x): x is TemplateExerciseRow => !!x)
  const move = (i: number, d: -1 | 1) => {
    const next = [...order]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    setOrder(next)
    saver.save(url, { exerciseOrder: next })
  }

  return (
    <div className="tr-stack">
      <div className="tr-grid-2">
        <TextField label="Name" value={t.name} onSave={name => saver.save(url, { name }, 'PATCH', true)} />
        <Select label="Day" value={t.dayOfWeek === null ? '' : String(t.dayOfWeek)} options={DAY_OPTIONS}
          onChange={v => saver.save(url, { dayOfWeek: v === '' ? null : Number(v) }, 'PATCH', true)} />
        <Select label="Type" value={t.kind} options={[{ value: 'lifting', label: 'Lifting' }, { value: 'recovery', label: 'Recovery' }, { value: 'optional', label: 'Optional / accessory' }]}
          onChange={kind => saver.save(url, { kind }, 'PATCH', true)} />
        <TextField label="Target minutes" type="number" value={t.targetMinutes} onSave={v => saver.save(url, { targetMinutes: v ? Number(v) : null })} />
      </div>
      <label className="tr-check">
        <input type="checkbox" defaultChecked={t.isRequired} onChange={e => saver.save(url, { isRequired: e.target.checked }, 'PATCH', true)} />
        Counts toward weekly adherence
      </label>
      <div>
        <span className="tr-label">Can also be done on</span>
        <div className="tr-row tr-wrap">
          {DAY_NAMES.map((d, i) => (
            <label key={d} className="tr-check" style={{ minHeight: 32, fontSize: '0.82rem' }}>
              <input type="checkbox" defaultChecked={t.altDays.includes(i)} onChange={e => {
                const next = e.target.checked ? [...t.altDays, i] : t.altDays.filter(x => x !== i)
                saver.save(url, { altDays: next }, 'PATCH', true)
              }} />{d.slice(0, 3)}
            </label>
          ))}
        </div>
      </div>
      <TextField label="Warm-up" multiline value={t.warmupNotes} onSave={warmupNotes => saver.save(url, { warmupNotes })} />
      <TextField label="Cooldown" multiline value={t.cooldownNotes} onSave={cooldownNotes => saver.save(url, { cooldownNotes })} />

      <div className="tr-eyebrow">Exercises</div>
      {slots.map((s, i) => (
        <SlotEditor key={s.id} s={s} exercises={exercises} saver={saver}
          onUp={i > 0 ? () => move(i, -1) : undefined} onDown={i < slots.length - 1 ? () => move(i, 1) : undefined} />
      ))}
      <div className="tr-row">
        <select className="tr-select" value={adding} onChange={e => setAdding(e.target.value)} aria-label="Exercise to add">
          <option value="">Add exercise…</option>
          {exercises.filter(e => !e.archived).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <button className="tr-btn" disabled={!adding} onClick={async () => {
          await saver.save('/api/training/template-exercises', { templateId: t.id, exerciseId: adding }, 'POST', true)
          setAdding('')
        }}>Add</button>
      </div>
      <button className="tr-link-btn" style={{ color: archiveArmed ? '#b3261e' : undefined, alignSelf: 'flex-start' }}
        onClick={() => (archiveArmed ? saver.save(url, { archived: true }, 'PATCH', true) : setArchiveArmed(true))}>
        {archiveArmed ? 'Tap again to remove this workout (logged sessions are kept)' : 'Remove workout'}
      </button>
    </div>
  )
}

function SlotEditor({ s, exercises, saver, onUp, onDown }: { s: TemplateExerciseRow; exercises: Exercise[]; saver: Saver; onUp?: () => void; onDown?: () => void }) {
  const url = `/api/training/template-exercises/${s.id}`
  const num = (field: string) => (v: string) => saver.save(url, { [field]: Number(v) }, 'PATCH', true)
  return (
    <div className="tr-card" style={{ background: '#f6f6f6', boxShadow: 'none' }}>
      <div className="tr-stack" style={{ gap: 10 }}>
        <div className="tr-row">
          <select className="tr-select" value={s.exercise_id} aria-label="Exercise"
            onChange={e => saver.save(url, { exerciseId: e.target.value }, 'PATCH', true)}>
            {exercises.filter(e => !e.archived || e.id === s.exercise_id).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <button className="tr-btn tr-btn-sm" disabled={!onUp} onClick={onUp} aria-label="Move up">↑</button>
          <button className="tr-btn tr-btn-sm" disabled={!onDown} onClick={onDown} aria-label="Move down">↓</button>
        </div>
        <div className="tr-slot-grid">
          <TextField label="Sets" type="number" value={s.target_sets} onSave={num('targetSets')} />
          <TextField label="Reps min" type="number" value={s.rep_min} onSave={num('repMin')} />
          <TextField label="Reps max" type="number" value={s.rep_max} onSave={num('repMax')} />
          <TextField label="Rest min (s)" type="number" value={s.rest_seconds_min} onSave={num('restSecondsMin')} />
          <TextField label="Rest max (s)" type="number" value={s.rest_seconds_max} onSave={num('restSecondsMax')} />
        </div>
        <div className="tr-grid-2">
          <Select label="Priority" value={s.priority} options={[{ value: 'primary', label: 'Primary (main lift)' }, { value: 'secondary', label: 'Secondary' }, { value: 'accessory', label: 'Accessory' }]}
            onChange={priority => saver.save(url, { priority })} />
          <TextField label="Superset group" value={s.superset_group} placeholder="e.g. A" onSave={v => saver.save(url, { supersetGroup: v || null })} />
        </div>
        <TextField label="Notes" value={s.notes} onSave={v => saver.save(url, { notes: v || null })} />
        <div className="tr-between">
          <label className="tr-check" style={{ minHeight: 32 }}>
            <input type="checkbox" defaultChecked={s.is_optional} onChange={e => saver.save(url, { isOptional: e.target.checked })} /> Optional
          </label>
          <button className="tr-btn tr-btn-sm tr-btn-danger" onClick={() => saver.save(url, null, 'DELETE', true)}>Remove</button>
        </div>
      </div>
    </div>
  )
}

// ── Exercise library ────────────────────────────────────────────────────────

function Exercises({ exercises, saver }: { exercises: Exercise[]; saver: Saver }) {
  const [open, setOpen] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const list = exercises.filter(e => showArchived || !e.archived)
  return (
    <div className="tr-stack">
      <div className="tr-card tr-row">
        <input className="tr-input" placeholder="New exercise name" value={newName} onChange={e => setNewName(e.target.value)} aria-label="New exercise name" />
        <button className="tr-btn" disabled={!newName.trim()} onClick={async () => {
          const r = await saver.save('/api/training/exercises', { name: newName.trim() }, 'POST', true)
          if (r?.id) { setNewName(''); setOpen(r.id) }
        }}>Add</button>
      </div>
      <div className="tr-card tr-card-flush">
        <ul className="tr-list">
          {list.map(e => (
            <li key={e.id}>
              <button className="tr-between" style={{ width: '100%', background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}
                onClick={() => setOpen(o => (o === e.id ? null : e.id))} aria-expanded={open === e.id}>
                <span>{e.name}{e.archived ? ' (archived)' : ''}</span>
                <span className="tr-muted tr-small">{e.muscle_group} · {e.equipment}</span>
              </button>
              {open === e.id && <div style={{ marginTop: 12 }}><ExerciseEditor e={e} all={exercises} saver={saver} /></div>}
            </li>
          ))}
        </ul>
      </div>
      <label className="tr-check"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> Show archived</label>
    </div>
  )
}

function ExerciseEditor({ e, all, saver }: { e: Exercise; all: Exercise[]; saver: Saver }) {
  const url = `/api/training/exercises/${e.id}`
  const [subs, setSubs] = useState(e.substituteIds)
  return (
    <div className="tr-stack">
      <div className="tr-grid-2">
        <TextField label="Name" value={e.name} onSave={name => saver.save(url, { name }, 'PATCH', true)} />
        <TextField label="Muscle group" value={e.muscle_group} onSave={muscleGroup => saver.save(url, { muscleGroup }, 'PATCH', true)} />
        <Select label="Equipment" value={e.equipment as 'barbell'} options={['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'].map(v => ({ value: v as 'barbell', label: v }))}
          onChange={equipment => saver.save(url, { equipment })} />
        <TextField label="Equipment setup (machine)" value={e.equipment_key} onSave={equipmentKey => saver.save(url, { equipmentKey: equipmentKey || 'default' })} />
      </div>
      <p className="tr-muted tr-small">Changing the equipment setup starts a separate comparison history (e.g. a different leg-press machine).</p>
      <div className="tr-row tr-wrap" style={{ gap: 16 }}>
        <label className="tr-check"><input type="checkbox" defaultChecked={e.is_bodyweight} onChange={x => saver.save(url, { isBodyweight: x.target.checked })} /> Bodyweight (weight = added load)</label>
        <label className="tr-check"><input type="checkbox" defaultChecked={e.per_side} onChange={x => saver.save(url, { perSide: x.target.checked })} /> Per side</label>
        <label className="tr-check"><input type="checkbox" defaultChecked={e.measure === 'seconds'} onChange={x => saver.save(url, { measure: x.target.checked ? 'seconds' : 'reps' })} /> Timed (seconds)</label>
        <label className="tr-check"><input type="checkbox" defaultChecked={e.is_priority} onChange={x => saver.save(url, { isPriority: x.target.checked })} /> Priority chart</label>
      </div>
      <TextField label="Core-bracing & technique cues" multiline value={e.bracing_cues} onSave={cues => saver.save(url, { cues: cues || null })} />
      <TextField label="Instructions" multiline value={e.instructions} onSave={instructions => saver.save(url, { instructions: instructions || null })} />
      <TextField label="Notes" multiline value={e.notes} onSave={notes => saver.save(url, { notes: notes || null })} />

      <div className="tr-eyebrow">Progression</div>
      <div className="tr-grid-2">
        <Select label="Policy" value={e.policy} options={[
          { value: 'double', label: 'Double progression' }, { value: 'reps_only', label: 'Reps only (no load increases)' }, { value: 'manual', label: 'Manual' },
        ]} onChange={policy => saver.save(url, { policy })} />
        <TextField label="Max single increase (%)" type="number" value={e.max_increase_pct} onSave={v => saver.save(url, { maxIncreasePct: Number(v) })} />
        <TextField label="Increment (lb)" type="number" value={e.increment_lb} onSave={v => saver.save(url, { incrementLb: Number(v) })} />
        <TextField label="Increment (kg)" type="number" value={e.increment_kg} onSave={v => saver.save(url, { incrementKg: Number(v) })} />
      </div>

      <div>
        <span className="tr-label">Substitutions</span>
        <div className="tr-row tr-wrap">
          {subs.map(id => (
            <button key={id} className="tr-pill" style={{ border: 0, cursor: 'pointer' }} aria-label="Remove substitution"
              onClick={() => { const next = subs.filter(x => x !== id); setSubs(next); saver.save(url, { substituteIds: next }) }}>
              {all.find(x => x.id === id)?.name} ✕
            </button>
          ))}
          <select className="tr-select" style={{ maxWidth: 240 }} value="" aria-label="Add substitution"
            onChange={x => { if (!x.target.value) return; const next = [...subs, x.target.value]; setSubs(next); saver.save(url, { substituteIds: next }) }}>
            <option value="">+ Add substitute…</option>
            {all.filter(x => x.id !== e.id && !subs.includes(x.id) && !x.archived).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
      </div>
      <button className="tr-link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => saver.save(url, { archived: !e.archived }, 'PATCH', true)}>
        {e.archived ? 'Restore exercise' : 'Archive exercise (history is kept)'}
      </button>
    </div>
  )
}

// ── Training blocks ─────────────────────────────────────────────────────────

function Blocks({ program, programs, saver }: { program: ProgramRow | null; programs: ProgramSummary[]; saver: Saver }) {
  const [armed, setArmed] = useState(false)
  const active = programs.find(p => p.isActive)
  return (
    <div className="tr-stack">
      {active && (
        <div className="tr-card tr-stack">
          <div className="tr-h2">Current block</div>
          <TextField key={active.id} label="Start date (week 1 begins here)" type="date" value={active.startedOn}
            onSave={v => { if (v) saver.save(`/api/training/programs/${active.id}`, { startedOn: v }, 'PATCH', true) }} />
        </div>
      )}
      {program && (
        <div className="tr-card tr-stack">
          <div className="tr-h2">Start a new training block</div>
          <p className="tr-muted tr-small">
            Copies the current workouts into a new block you can edit freely. All logged history stays intact and
            progression continues per exercise.
          </p>
          <button className="tr-btn" onClick={async () => {
            if (!armed) { setArmed(true); return }
            await saver.save('/api/training/programs', { sourceId: program.id }, 'POST', true)
            setArmed(false)
          }}>{armed ? 'Tap again to start the new block' : 'New block from current program'}</button>
        </div>
      )}
      <div className="tr-card tr-card-flush">
        <ul className="tr-list">
          {programs.map(p => (
            <li key={p.id} className="tr-between">
              <div>
                <strong>{p.name}</strong>
                <div className="tr-small tr-muted">{p.startedOn ?? '—'}{p.endedOn ? ` → ${p.endedOn}` : p.isActive ? ' → now' : ''}</div>
              </div>
              {p.isActive ? <span className="tr-pill">Active</span>
                : <button className="tr-btn tr-btn-sm" onClick={() => saver.save(`/api/training/programs/${p.id}`, { activate: true }, 'PATCH', true)}>Activate</button>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
