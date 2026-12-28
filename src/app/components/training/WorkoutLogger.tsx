'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SessionDTO, SessionExerciseDTO, SetDTO } from '@training/repo/sessions'
import { formatWeight } from '@training/units'
import { api, enqueue, flushNow, newId, pendingOps, subscribeSync, type SyncState } from './client'
import { formatSets, restLabel } from './format'
import RecoveryForm, { type RecoveryValue } from './RecoveryForm'
import RestTimer, { startRest } from './RestTimer'

interface LibraryExercise { id: string; name: string; muscle_group: string }

const DAY_MODES: { value: SessionDTO['dayMode']; label: string }[] = [
  { value: 'push', label: 'Push' },
  { value: 'normal', label: 'Normal' },
  { value: 'reps', label: 'Reps' },
  { value: 'hold', label: 'Hold' },
  { value: 'light', label: 'Light' },
]

// ── helpers ─────────────────────────────────────────────────────────────────

function sortSets(sets: SetDTO[]): SetDTO[] {
  return [...sets].sort((a, b) => (a.kind === b.kind ? a.setIndex - b.setIndex : a.kind === 'warmup' ? -1 : 1))
}

function isExerciseDone(e: SessionExerciseDTO): boolean {
  const working = e.sets.filter(s => s.kind === 'working' && !s.skipped)
  return e.skipped || (working.length > 0 && working.every(s => s.completed))
}

function setBody(seId: string, s: SetDTO) {
  return { sessionExerciseId: seId, setIndex: s.setIndex, kind: s.kind, weight: s.weight, unit: s.unit, reps: s.reps,
    rir: s.rir, completed: s.completed, skipped: s.skipped, clientUpdatedAt: s.clientUpdatedAt }
}

/** Re-apply queued (not yet synced) set edits on top of server data, so nothing typed is lost. */
function overlayPending(session: SessionDTO): SessionDTO {
  const ops = pendingOps().filter(o => o.key.startsWith('set:'))
  if (!ops.length) return session
  const exercises = session.exercises.map(e => {
    let sets = e.sets
    for (const op of ops) {
      const id = op.key.slice(4)
      if (op.method === 'DELETE') { sets = sets.filter(s => s.id !== id); continue }
      const b = op.body as ReturnType<typeof setBody>
      if (b.sessionExerciseId !== e.id) continue
      const next: SetDTO = { id, setIndex: b.setIndex, kind: b.kind, weight: b.weight, unit: b.unit, reps: b.reps, rir: b.rir,
        completed: b.completed, skipped: b.skipped, clientUpdatedAt: b.clientUpdatedAt }
      sets = sets.some(s => s.id === id) ? sets.map(s => (s.id === id ? next : s)) : [...sets, next]
    }
    return { ...e, sets }
  })
  return { ...session, exercises }
}

function parseNum(v: string): number | null {
  if (v.trim() === '') return null
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : null
}

function useElapsed(startIso: string, active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [active])
  const mins = Math.max(0, Math.round((now - Date.parse(startIso)) / 60000))
  return mins >= 60 ? `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')} h` : `${mins} min`
}

// ── main component ──────────────────────────────────────────────────────────

export default function WorkoutLogger({ initial, library }: { initial: SessionDTO; library: LibraryExercise[] }) {
  const router = useRouter()
  const [session, setSessionState] = useState<SessionDTO>(initial)
  // Mutations compute the next state synchronously from this ref so queued writes always
  // carry exactly what is rendered (no reliance on when React runs state updaters).
  const sessionRef = useRef(session)
  const setSession = useCallback((fn: SessionDTO | ((s: SessionDTO) => SessionDTO)) => {
    const next = typeof fn === 'function' ? fn(sessionRef.current) : fn
    sessionRef.current = next
    setSessionState(next)
    return next
  }, [])
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [finishing, setFinishing] = useState(false)
  const [toast, setToast] = useState('')
  const [showWarmup, setShowWarmup] = useState(false)
  const [adding, setAdding] = useState(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>()
  // Exercises already finished when the page opened start collapsed. Ones finished during
  // this visit stay open, so the card under your thumb never jumps away mid-tap.
  const [initiallyDone] = useState(() => new Set(initial.exercises.filter(isExerciseDone).map(e => e.id)))
  const lastToggle = useRef<{ id: string; at: number }>({ id: '', at: 0 })
  const active = session.status === 'in_progress'
  const elapsed = useElapsed(session.startedAt, active)

  const say = useCallback((msg: string) => {
    setToast(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 3200)
  }, [])

  useEffect(() => {
    setSession(s => overlayPending(s))
    // Sync status renders in <SyncBadge>; here we only surface errors, so a save never
    // re-renders the whole workout.
    let lastError: string | undefined
    const unsub = subscribeSync(st => {
      const err = st.status === 'error' ? st.error : undefined
      if (err && err !== lastError) say(err)
      lastError = err
    })
    flushNow()
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingOps().length) { flushNow(); e.preventDefault() }
    }
    const onHide = () => { if (document.visibilityState === 'hidden') flushNow() }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('visibilitychange', onHide)
    return () => { unsub(); window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('visibilitychange', onHide) }
  }, [setSession, say])

  const refetch = useCallback(async () => {
    await flushNow()
    const fresh = await api<SessionDTO>(`/api/training/sessions/${session.id}`)
    setSession(overlayPending(fresh))
  }, [session.id, setSession])

  // ── local mutations (optimistic + queued) ──

  const mutateExercise = useCallback((seId: string, fn: (e: SessionExerciseDTO) => SessionExerciseDTO) => {
    setSession(s => ({ ...s, exercises: s.exercises.map(e => (e.id === seId ? fn(e) : e)) }))
  }, [setSession])

  const saveSet = useCallback((seId: string, set: SetDTO) => {
    enqueue({ key: `set:${set.id}`, method: 'PUT', url: `/api/training/sets/${set.id}`, body: setBody(seId, set) })
  }, [])

  const updateSet = useCallback((seId: string, setId: string, patch: Partial<SetDTO>, propagateWeight = false) => {
    const stamp = new Date().toISOString()
    let changed: SetDTO[] = []
    mutateExercise(seId, e => {
      const target = e.sets.find(s => s.id === setId)
      if (!target) return e
      const oldWeight = target.weight
      const sets = e.sets.map(s => {
        if (s.id === setId) return { ...s, ...patch, clientUpdatedAt: stamp }
        // Carry a changed weight forward to later, untouched sets of the same kind.
        if (propagateWeight && 'weight' in patch && s.kind === target.kind && !s.completed && s.setIndex > target.setIndex && s.weight === oldWeight) {
          return { ...s, weight: patch.weight ?? null, clientUpdatedAt: stamp }
        }
        return s
      })
      changed = sets.filter(s => s.clientUpdatedAt === stamp)
      return { ...e, sets }
    })
    changed.forEach(s => saveSet(seId, s))
  }, [mutateExercise, saveSet])

  const addSet = useCallback((e: SessionExerciseDTO, kind: 'warmup' | 'working') => {
    const sameKind = e.sets.filter(s => s.kind === kind)
    const last = sortSets(sameKind).at(-1)
    const working = sortSets(e.sets.filter(s => s.kind === 'working'))
    const set: SetDTO = {
      id: newId(),
      setIndex: e.sets.reduce((m, s) => Math.max(m, s.setIndex), -1) + 1,
      kind,
      weight: kind === 'warmup'
        ? (working[0]?.weight ?? e.suggestedWeight) !== null ? Math.round(((working[0]?.weight ?? e.suggestedWeight ?? 0) * 0.5) / 5) * 5 : null
        : last?.weight ?? e.suggestedWeight ?? (e.isBodyweight ? 0 : null),
      unit: session.unit,
      reps: null,
      rir: null,
      completed: false,
      skipped: false,
      clientUpdatedAt: new Date().toISOString(),
    }
    mutateExercise(e.id, x => ({ ...x, sets: [...x.sets, set] }))
    saveSet(e.id, set)
  }, [mutateExercise, saveSet, session.unit])

  /** One-tap "feeling strong / weak": move every remaining working set by one load step. */
  const nudge = useCallback((seId: string, dir: 1 | -1) => {
    const stamp = new Date().toISOString()
    let changed: SetDTO[] = []
    let to: number | null = null
    mutateExercise(seId, e => {
      const sets = e.sets.map(s => {
        if (s.kind !== 'working' || s.completed || s.skipped) return s
        const base = s.weight ?? e.suggestedWeight ?? 0
        const w = Math.max(0, Math.round((base + dir * e.increment) * 100) / 100)
        to = w
        return { ...s, weight: w, clientUpdatedAt: stamp }
      })
      changed = sets.filter(s => s.clientUpdatedAt === stamp)
      return { ...e, sets }
    })
    changed.forEach(s => saveSet(seId, s))
    const ex = sessionRef.current.exercises.find(x => x.id === seId)
    if (to !== null && ex) say(`Remaining sets → ${formatWeight(to, session.unit, ex.isBodyweight)}`)
    else say('No open sets to change')
  }, [mutateExercise, saveSet, say, session.unit])

  const removeSet = useCallback((seId: string, setId: string) => {
    mutateExercise(seId, e => ({ ...e, sets: e.sets.filter(s => s.id !== setId) }))
    enqueue({ key: `set:${setId}`, method: 'DELETE', url: `/api/training/sets/${setId}` })
  }, [mutateExercise])

  const patchExercise = useCallback((seId: string, patch: Partial<Pick<SessionExerciseDTO, 'notes' | 'techniqueOk' | 'painFlag' | 'skipped'>>) => {
    mutateExercise(seId, e => ({ ...e, ...patch }))
    for (const [k, v] of Object.entries(patch)) {
      enqueue({ key: `se:${seId}:${k}`, method: 'PATCH', url: `/api/training/session-exercises/${seId}`, body: { [k]: v } }, k === 'notes' ? 1200 : 400)
    }
  }, [mutateExercise])

  const toggleComplete = useCallback((seId: string, setId: string, index: number) => {
    const e = sessionRef.current.exercises.find(x => x.id === seId)
    const s = e?.sets.find(x => x.id === setId)
    if (!e || !s) return
    // A second tap within 450 ms on the same ✓ is a "did it register?" re-tap, not an undo.
    const now = Date.now()
    if (lastToggle.current.id === setId && now - lastToggle.current.at < 450) return
    lastToggle.current = { id: setId, at: now }
    if (s.completed) {
      updateSet(e.id, s.id, { completed: false })
      return
    }
    if (s.weight === null && e.suggestedWeight === null && !e.isBodyweight) {
      say('Enter the weight first')
      document.querySelector<HTMLInputElement>(`input[data-set-weight="${s.id}"]`)?.focus()
      return
    }
    const target = e.recommendation?.targetReps[index] ?? e.repMin ?? null
    const patch: Partial<SetDTO> = { completed: true, skipped: false }
    if (s.reps === null && s.kind === 'working' && target !== null) patch.reps = target
    if (s.weight === null && e.suggestedWeight !== null) patch.weight = e.suggestedWeight
    if (s.weight === null && e.isBodyweight) patch.weight = 0
    updateSet(e.id, s.id, patch)
    if (s.kind === 'working' && e.restSeconds) {
      const remaining = e.sets.filter(x => x.kind === 'working' && !x.completed && !x.skipped && x.id !== s.id).length
      startRest(e.restSeconds, remaining ? `${e.name} · ${remaining} set${remaining > 1 ? 's' : ''} left` : `Next exercise`)
    }
  }, [updateSet, say])

  // ── structural changes (online) ──

  const structural = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn()
      await refetch()
      if (ok) say(ok)
    } catch (err) {
      say((err as Error).message)
    }
  }, [refetch, say])

  const substitute = useCallback((seId: string, exerciseId: string) =>
    structural(() => api(`/api/training/session-exercises/${seId}`, { method: 'PATCH', body: { exerciseId } }), 'Exercise substituted'), [structural])
  const addExercise = (exerciseId: string) =>
    structural(() => api(`/api/training/sessions/${session.id}/exercises`, { method: 'POST', body: { id: newId(), exerciseId } }), 'Exercise added')
  const removeExercise = useCallback((seId: string) =>
    structural(() => api(`/api/training/session-exercises/${seId}`, { method: 'DELETE' }), 'Exercise removed'), [structural])
  const addSetById = useCallback((seId: string, kind: 'warmup' | 'working') => {
    const e = sessionRef.current.exercises.find(x => x.id === seId)
    if (e) addSet(e, kind)
  }, [addSet])
  const toggleOpen = useCallback((seId: string, open: boolean) => setExpanded(x => ({ ...x, [seId]: !open })), [])

  const [modeOpen, setModeOpen] = useState(false)
  const changeMode = (dayMode: SessionDTO['dayMode']) => {
    setModeOpen(false)
    if (dayMode === session.dayMode) return
    structural(() => api(`/api/training/sessions/${session.id}`, { method: 'PATCH', body: { dayMode } }),
      `${DAY_MODES.find(m => m.value === dayMode)?.label} day — open exercises updated`)
  }

  async function setStatus(status: 'in_progress' | 'completed' | 'abandoned') {
    await flushNow()
    await api(`/api/training/sessions/${session.id}`, { method: 'PATCH', body: { status } })
    setSession(s => ({ ...s, status, completedAt: status === 'completed' ? new Date().toISOString() : null }))
  }

  async function pause() {
    await flushNow()
    router.push('/training')
    router.refresh()
  }

  async function complete(recovery: RecoveryValue | null) {
    try {
      // Only send what was actually filled in, so an untouched form never overwrites an
      // earlier check-in or sauna entry for the same day.
      const r = recovery?.recovery
      const touched = r && (r.energy || r.sleep || r.soreness || r.painNote || r.cooldown || r.stretching || r.hydration || r.meal)
      if (touched || recovery?.sauna) {
        await api('/api/training/recovery', {
          method: 'PUT',
          body: { date: session.sessionDate, sessionId: session.id, ...(touched ? { recovery: r } : {}), ...(recovery?.sauna ? { sauna: recovery.sauna } : {}) },
        })
      }
      await setStatus('completed')
      setFinishing(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      say('Workout saved ✓')
      router.refresh()
    } catch (err) {
      say((err as Error).message)
    }
  }

  const stats = useMemo(() => {
    const working = session.exercises.flatMap(e => e.sets.filter(s => s.kind === 'working'))
    return { done: working.filter(s => s.completed).length, total: working.filter(s => !s.skipped).length }
  }, [session.exercises])

  const firstOpen = session.exercises.find(e => !isExerciseDone(e))?.id

  return (
    <div className="tr-stack">
      <div className="tr-wk-head">
        <div className="tr-between">
          <div style={{ minWidth: 0 }}>
            <div className="tr-h2" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{session.name}</div>
            <div className="tr-row tr-small tr-muted tr-num">
              <span>{active ? elapsed : session.status === 'completed' ? 'Completed' : 'Discarded'}</span>
              <span>·</span>
              <span>{stats.done}/{stats.total} sets</span>
              <span>·</span>
              <SyncBadge />
            </div>
            {active && (
              <button className="tr-pill tr-mode-chip" style={{ marginTop: 4 }} onClick={() => setModeOpen(o => !o)} aria-expanded={modeOpen}>
                {session.dayModeLabel} day ▾
              </button>
            )}
          </div>
          {active ? (
            <div className="tr-row">
              <button className="tr-btn tr-btn-sm" onClick={pause}>Pause</button>
              <button className="tr-btn tr-btn-sm tr-btn-primary" onClick={() => setFinishing(true)}>Finish</button>
            </div>
          ) : (
            <Link className="tr-btn tr-btn-sm" href="/training">Done</Link>
          )}
        </div>
        {active && modeOpen && (
          <div className="tr-stack" style={{ gap: 6, marginTop: 8 }}>
            <div className="tr-seg tr-mode-seg" role="group" aria-label="Day mode">
              {DAY_MODES.map(m => (
                <button key={m.value} aria-pressed={session.dayMode === m.value} onClick={() => changeMode(m.value)}>{m.label}</button>
              ))}
            </div>
            <p className="tr-small tr-muted">Changes targets for exercises you haven’t started. Push = add weight where close · Reps = same weight, more reps · Hold = repeat last time · Light = ~10% lighter.</p>
          </div>
        )}
        {active && <RestTimer />}
      </div>

      {session.status === 'completed' && (
        <div className="tr-callout">
          Completed {session.sessionDate}. You can still edit anything here — changes save automatically.{' '}
          <button className="tr-link-btn" onClick={() => setStatus('in_progress').catch(err => say((err as Error).message))}>Reopen workout</button>
        </div>
      )}

      {(session.warmupNotes || session.cooldownNotes) && active && (
        <div className="tr-card" style={{ padding: '10px 14px' }}>
          <button className="tr-link-btn" style={{ textDecoration: 'none', width: '100%', textAlign: 'left' }} onClick={() => setShowWarmup(v => !v)} aria-expanded={showWarmup}>
            <span className="tr-between"><strong style={{ color: '#1a1a1a' }}>Warm-up &amp; cooldown</strong><span>{showWarmup ? '−' : '+'}</span></span>
          </button>
          {showWarmup && (
            <div className="tr-small tr-stack" style={{ marginTop: 8, gap: 6 }}>
              {session.warmupNotes && <p><strong>Before:</strong> {session.warmupNotes}</p>}
              {session.cooldownNotes && <p><strong>After:</strong> {session.cooldownNotes}</p>}
              {session.targetMinutes && <p className="tr-muted">Target ~{session.targetMinutes} min. Take longer rather than rushing heavy sets.</p>}
            </div>
          )}
        </div>
      )}

      {session.exercises.length === 0 && (
        <div className="tr-card tr-muted">No exercises yet — add one below.</div>
      )}

      {session.exercises.map(e => {
        const done = isExerciseDone(e)
        const open = expanded[e.id] ?? (!initiallyDone.has(e.id) || e.id === firstOpen)
        return (
          <ExerciseCard
            key={e.id}
            e={e}
            open={open}
            done={done}
            unit={session.unit}
            library={library}
            onToggleOpen={toggleOpen}
            onSet={updateSet}
            onToggleComplete={toggleComplete}
            onAddSet={addSetById}
            onRemoveSet={removeSet}
            onPatch={patchExercise}
            onSubstitute={substitute}
            onRemove={removeExercise}
            onNudge={active ? nudge : undefined}
          />
        )
      })}

      <div className="tr-card tr-stack">
        {adding ? (
          <ExercisePicker library={library} onPick={id => { setAdding(false); addExercise(id) }} onCancel={() => setAdding(false)} />
        ) : (
          <button className="tr-btn tr-btn-block" onClick={() => setAdding(true)}>+ Add exercise</button>
        )}
        <SessionNotes value={session.notes} onChange={notes => {
          setSession(s => ({ ...s, notes }))
          enqueue({ key: `session:${session.id}:notes`, method: 'PATCH', url: `/api/training/sessions/${session.id}`, body: { notes } }, 1200)
        }} />
        {active && stats.done === 0 && (
          <DiscardButton onDiscard={async () => {
            await api(`/api/training/sessions/${session.id}`, { method: 'DELETE' })
            router.push('/training')
            router.refresh()
          }} />
        )}
      </div>

      {active && <button className="tr-btn tr-btn-primary tr-btn-lg tr-btn-block" onClick={() => setFinishing(true)}>Finish workout</button>}

      {finishing && (
        <FinishSheet
          stats={stats}
          date={session.sessionDate}
          onCancel={() => setFinishing(false)}
          onComplete={complete}
        />
      )}
      {toast && <div className="tr-toast" role="status">{toast}</div>}
    </div>
  )
}

// ── Exercise card ───────────────────────────────────────────────────────────

type ExercisePatch = Partial<Pick<SessionExerciseDTO, 'notes' | 'techniqueOk' | 'painFlag' | 'skipped'>>

/**
 * Memoised with seId-based callbacks that are stable for the life of the logger, so a tap
 * re-renders only the card it touched — not every card and set row in the workout.
 */
const ExerciseCard = memo(function ExerciseCard(cardProps: {
  e: SessionExerciseDTO
  open: boolean
  done: boolean
  unit: 'lb' | 'kg'
  library: LibraryExercise[]
  onToggleOpen: (seId: string, open: boolean) => void
  onSet: (seId: string, setId: string, patch: Partial<SetDTO>, propagate?: boolean) => void
  onToggleComplete: (seId: string, setId: string, index: number) => void
  onAddSet: (seId: string, kind: 'warmup' | 'working') => void
  onRemoveSet: (seId: string, setId: string) => void
  onPatch: (seId: string, patch: ExercisePatch) => void
  onSubstitute: (seId: string, exerciseId: string) => void
  onRemove: (seId: string) => void
  onNudge?: (seId: string, dir: 1 | -1) => void
}) {
  const { e, open, done, unit } = cardProps
  const id = e.id
  const props = {
    library: cardProps.library,
    onToggleOpen: () => cardProps.onToggleOpen(id, open),
    onSet: (setId: string, patch: Partial<SetDTO>, propagate?: boolean) => cardProps.onSet(id, setId, patch, propagate),
    onToggleComplete: (s: SetDTO, index: number) => cardProps.onToggleComplete(id, s.id, index),
    onAddSet: (kind: 'warmup' | 'working') => cardProps.onAddSet(id, kind),
    onRemoveSet: (setId: string) => cardProps.onRemoveSet(id, setId),
    onPatch: (patch: ExercisePatch) => cardProps.onPatch(id, patch),
    onSubstitute: (exerciseId: string) => cardProps.onSubstitute(id, exerciseId),
    onRemove: () => cardProps.onRemove(id),
  }
  const [why, setWhy] = useState(false)
  const [cues, setCues] = useState(false)
  const [menu, setMenu] = useState(false)
  const [picking, setPicking] = useState(false)
  const [notesOpen, setNotesOpen] = useState(Boolean(e.notes))
  const [setMenuFor, setSetMenuFor] = useState<string | null>(null)
  const sets = sortSets(e.sets)
  const repWord = e.measure === 'seconds' ? 'sec' : 'reps'
  const target = e.repMin !== null ? `${e.plannedSets ?? sets.length} × ${e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`}${e.measure === 'seconds' ? ' s' : ''}${e.perSide ? ' /side' : ''}` : ''
  let workingNo = 0
  let warmNo = 0

  if (!open) {
    const working = sets.filter(s => s.kind === 'working' && s.completed)
    return (
      <div className={`tr-ex tr-ex-collapsed ${done ? 'tr-ex-done' : ''}`} onClick={props.onToggleOpen} role="button" tabIndex={0}
        onKeyDown={k => { if (k.key === 'Enter') props.onToggleOpen() }} aria-expanded={false}>
        <div className="tr-ex-head" style={{ paddingBottom: 14 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="tr-ex-title">{e.name}</div>
            <div className="tr-ex-target">{e.skipped ? 'Skipped' : formatSets(working, e.isBodyweight, e.measure)}</div>
          </div>
          <span className="tr-muted" aria-hidden>+</span>
        </div>
      </div>
    )
  }

  return (
    <section className={`tr-ex ${done ? 'tr-ex-done' : ''}`} aria-label={e.name}>
      <div className="tr-ex-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="tr-ex-title">{e.name}</div>
          <div className="tr-ex-target">
            {target}{e.restSeconds ? ` · rest ${restLabel(e.restSeconds, e.restSeconds)}` : ''}
          </div>
          <div className="tr-row tr-wrap" style={{ marginTop: 4, gap: 6 }}>
            {e.supersetGroup && <span className="tr-pill">Superset {e.supersetGroup}</span>}
            {e.isOptional && <span className="tr-pill">Optional</span>}
            {e.substitutedFor && <span className="tr-pill">Instead of {e.substitutedFor.name}</span>}
            {e.skipped && <span className="tr-pill">Skipped</span>}
          </div>
        </div>
        <button className="tr-btn tr-btn-sm tr-btn-ghost" aria-label="Exercise options" aria-expanded={menu} onClick={() => setMenu(m => !m)}>•••</button>
        {done && <button className="tr-btn tr-btn-sm tr-btn-ghost" aria-label="Collapse" onClick={props.onToggleOpen}>−</button>}
      </div>

      {menu && (
        <div className="tr-ex-foot" style={{ paddingTop: 0 }}>
          {e.substitutes.length > 0 || props.library.length ? (
            <button className="tr-btn tr-btn-sm" onClick={() => { setPicking(p => !p); setMenu(false) }}>Substitute</button>
          ) : null}
          <button className="tr-btn tr-btn-sm" onClick={() => { props.onAddSet('warmup'); setMenu(false) }}>+ Warm-up set</button>
          <button className="tr-btn tr-btn-sm" onClick={() => { props.onPatch({ skipped: !e.skipped }); setMenu(false) }}>{e.skipped ? 'Unskip' : 'Skip exercise'}</button>
          <button className="tr-btn tr-btn-sm" onClick={() => { setNotesOpen(true); setMenu(false) }}>Notes</button>
          {!e.sets.some(s => s.completed) && (
            <button className="tr-btn tr-btn-sm tr-btn-danger" onClick={() => { setMenu(false); props.onRemove() }}>Remove</button>
          )}
        </div>
      )}

      {picking && (
        <div style={{ padding: '0 14px 12px' }}>
          <ExercisePicker
            library={props.library.filter(l => l.id !== e.exerciseId)}
            suggested={e.substitutes}
            onPick={id => { setPicking(false); props.onSubstitute(id) }}
            onCancel={() => setPicking(false)}
          />
        </div>
      )}

      {!e.skipped && (
        <>
          <div className="tr-ex-info">
            <div className="tr-suggest">
              <div className="tr-k">Suggested</div>
              <div className="tr-v">
                {e.suggestedWeight !== null ? formatWeight(e.suggestedWeight, e.suggestedUnit ?? unit, e.isBodyweight) : 'Find baseline'}
                {cardProps.onNudge && e.measure === 'reps' && e.sets.some(s => s.kind === 'working' && !s.completed && !s.skipped) && (
                  <span className="tr-nudge">
                    <button onClick={() => cardProps.onNudge!(id, -1)} aria-label={`Lighter: remaining sets −${e.increment} ${unit}`}>−</button>
                    <button onClick={() => cardProps.onNudge!(id, 1)} aria-label={`Heavier: remaining sets +${e.increment} ${unit}`}>+</button>
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="tr-k">Last time{e.previous ? ` · ${e.previous.date.slice(5).replace('-', '/')}` : ''}</div>
              <div className="tr-v" style={{ fontSize: '0.86rem' }}>{e.previous ? formatSets(e.previous.sets, e.isBodyweight, e.measure) : '—'}</div>
            </div>
          </div>

          {e.recommendation && (
            <div className="tr-ex-detail">
              <span>{e.recommendation.summary}</span>{' '}
              <button className="tr-link-btn" onClick={() => setWhy(w => !w)} aria-expanded={why}>{why ? 'Hide' : 'Why?'}</button>
              {(e.cues || e.instructions) && <> · <button className="tr-link-btn" onClick={() => setCues(c => !c)} aria-expanded={cues}>{cues ? 'Hide cues' : 'Cues'}</button></>}
              {why && <ul>{e.recommendation.explanation.map((x, i) => <li key={i}>{x}</li>)}</ul>}
              {cues && (
                <div style={{ marginTop: 6 }}>
                  {e.cues && <p><strong>Cues:</strong> {e.cues}</p>}
                  {e.instructions && <p style={{ marginTop: 4 }}>{e.instructions}</p>}
                  {e.exerciseNotes && <p style={{ marginTop: 4 }} className="tr-muted">{e.exerciseNotes}</p>}
                </div>
              )}
            </div>
          )}

          <table className="tr-sets">
            <thead>
              <tr>
                <th scope="col">Set</th>
                <th scope="col">{e.isBodyweight ? `+${unit}` : unit}</th>
                <th scope="col">{repWord}{e.perSide ? '/side' : ''}</th>
                <th scope="col"><abbr title="Reps in reserve (optional)">RIR</abbr></th>
                <th scope="col"><span className="tr-sr">Done</span>✓</th>
              </tr>
            </thead>
            <tbody>
              {sets.map(s => {
                const label = s.kind === 'warmup' ? `W${++warmNo}` : String(++workingNo)
                const idx = s.kind === 'working' ? workingNo - 1 : -1
                const placeholder = s.kind === 'working' ? String(e.recommendation?.targetReps[idx] ?? e.repMin ?? '') : ''
                return (
                  <SetRows
                    key={s.id}
                    s={s}
                    label={label}
                    placeholder={placeholder}
                    menuOpen={setMenuFor === s.id}
                    onLabel={() => setSetMenuFor(m => (m === s.id ? null : s.id))}
                    onSet={(patch, propagate) => props.onSet(s.id, patch, propagate)}
                    onToggle={() => props.onToggleComplete(s, idx)}
                    onRemove={() => { setSetMenuFor(null); props.onRemoveSet(s.id) }}
                    onSkip={() => { setSetMenuFor(null); props.onSet(s.id, { skipped: !s.skipped, completed: false }) }}
                    onKind={() => { setSetMenuFor(null); props.onSet(s.id, { kind: s.kind === 'warmup' ? 'working' : 'warmup' }) }}
                  />
                )
              })}
            </tbody>
          </table>

          <div className="tr-ex-foot">
            <button className="tr-btn tr-btn-sm" onClick={() => props.onAddSet('working')}>+ Set</button>
            <div className="tr-seg" role="group" aria-label="Technique">
              <button aria-pressed={e.techniqueOk === true} onClick={() => props.onPatch({ techniqueOk: e.techniqueOk === true ? null : true })}>Form ✓</button>
              <button aria-pressed={e.techniqueOk === false} onClick={() => props.onPatch({ techniqueOk: e.techniqueOk === false ? null : false })}>Form issue</button>
            </div>
            <div className="tr-seg">
              <button aria-pressed={e.painFlag} onClick={() => props.onPatch({ painFlag: !e.painFlag })}>Pain</button>
            </div>
          </div>
          {e.painFlag && <div className="tr-ex-detail"><div className="tr-callout tr-callout-warn">Stop if it hurts. The next suggestion won&apos;t add load; consider a substitute.</div></div>}
        </>
      )}

      {notesOpen && (
        <div className="tr-ex-detail">
          <NotesField value={e.notes} placeholder="Notes for this exercise" onChange={notes => props.onPatch({ notes })} />
        </div>
      )}
    </section>
  )
})

function SetRows(props: {
  s: SetDTO
  label: string
  placeholder: string
  menuOpen: boolean
  onLabel: () => void
  onSet: (patch: Partial<SetDTO>, propagate?: boolean) => void
  onToggle: () => void
  onRemove: () => void
  onSkip: () => void
  onKind: () => void
}) {
  const { s } = props
  // Local text state so "12." or "" can be typed freely; committed as numbers.
  const [w, setW] = useState(s.weight === null ? '' : String(s.weight))
  const [r, setR] = useState(s.reps === null ? '' : String(s.reps))
  // Sync from props only when the field isn't being edited, so a value arriving from
  // elsewhere (propagation, ✓ autofill, a server refetch) never rewrites what's being typed.
  const editing = useRef<'w' | 'r' | null>(null)
  useEffect(() => { if (editing.current !== 'w') setW(s.weight === null ? '' : String(s.weight)) }, [s.weight])
  useEffect(() => { if (editing.current !== 'r') setR(s.reps === null ? '' : String(s.reps)) }, [s.reps])
  const focusSelect = (which: 'w' | 'r') => (ev: React.FocusEvent<HTMLInputElement>) => {
    editing.current = which
    const el = ev.target
    // iOS ignores select() during the focus event itself; defer one tick.
    setTimeout(() => { if (document.activeElement === el) el.setSelectionRange(0, el.value.length) }, 0)
  }
  const blur = () => {
    editing.current = null
    setW(s.weight === null ? '' : String(s.weight))
    setR(s.reps === null ? '' : String(s.reps))
  }

  return (
    <>
      <tr className={s.completed ? 'tr-set-done' : s.skipped ? 'tr-set-skipped' : ''}>
        <td>
          <button className={`tr-set-label ${s.kind === 'warmup' ? 'tr-warm' : ''}`} onClick={props.onLabel}
            aria-label={`Set ${props.label} options`} aria-expanded={props.menuOpen}>{props.label}</button>
        </td>
        <td>
          <input className="tr-set-input" inputMode="decimal" enterKeyHint="next" aria-label={`Set ${props.label} weight`} data-set-weight={s.id}
            value={w} onChange={ev => {
              setW(ev.target.value)
              const n = parseNum(ev.target.value)
              if (n !== null || ev.target.value === '') props.onSet({ weight: n }, true)
            }} onFocus={focusSelect('w')} onBlur={blur} autoComplete="off" />
        </td>
        <td>
          <input className="tr-set-input" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" aria-label={`Set ${props.label} reps`}
            placeholder={props.placeholder} value={r} onChange={ev => {
              setR(ev.target.value)
              const n = parseNum(ev.target.value)
              if (n !== null || ev.target.value === '') props.onSet({ reps: n === null ? null : Math.round(n) })
            }} onFocus={focusSelect('r')} onBlur={blur} autoComplete="off" />
        </td>
        <td>
          <select className="tr-set-rir" aria-label={`Set ${props.label} reps in reserve`} value={s.rir === null ? '' : String(s.rir)}
            onChange={ev => props.onSet({ rir: ev.target.value === '' ? null : Number(ev.target.value) })}>
            <option value="">–</option>
            {[0, 1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n === 5 ? '5+' : n}</option>)}
          </select>
        </td>
        <td>
          <button className="tr-set-check" aria-pressed={s.completed} aria-label={`Mark set ${props.label} ${s.completed ? 'not done' : 'done'}`} onClick={props.onToggle}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </button>
        </td>
      </tr>
      {props.menuOpen && (
        <tr className="tr-set-actions">
          <td colSpan={5}>
            <div className="tr-row tr-wrap">
              <button className="tr-btn tr-btn-sm" onClick={props.onSkip}>{s.skipped ? 'Unskip' : 'Skip set'}</button>
              <button className="tr-btn tr-btn-sm" onClick={props.onKind}>{s.kind === 'warmup' ? 'Make working set' : 'Make warm-up'}</button>
              <button className="tr-btn tr-btn-sm tr-btn-danger" onClick={props.onRemove}>Delete set</button>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

// ── small pieces ────────────────────────────────────────────────────────────

/** Owns the sync subscription so "Saving…/Saved" updates re-render only this label. */
function SyncBadge() {
  const [sync, setSync] = useState<SyncState>({ pending: 0, status: 'idle' })
  useEffect(() => subscribeSync(setSync), [])
  const label = sync.status === 'offline'
    ? `Offline · ${sync.pending} queued`
    : sync.status === 'error' ? 'Sync issue'
      : sync.pending > 0 || sync.status === 'saving' ? 'Saving…' : 'Saved'
  return (
    <span className={`tr-sync ${sync.status === 'offline' ? 'tr-sync-offline' : sync.status === 'error' ? 'tr-sync-error' : ''}`} aria-live="polite">{label}</span>
  )
}

function ExercisePicker({ library, suggested = [], onPick, onCancel }: {
  library: LibraryExercise[]; suggested?: { id: string; name: string }[]; onPick: (id: string) => void; onCancel: () => void
}) {
  const [q, setQ] = useState('')
  const filtered = library.filter(l => `${l.name} ${l.muscle_group}`.toLowerCase().includes(q.toLowerCase())).slice(0, 30)
  return (
    <div className="tr-stack" style={{ gap: 8 }}>
      {suggested.length > 0 && (
        <div className="tr-row tr-wrap">
          {suggested.map(s => <button key={s.id} className="tr-btn tr-btn-sm" onClick={() => onPick(s.id)}>{s.name}</button>)}
        </div>
      )}
      <input className="tr-input" placeholder="Search exercises" value={q} onChange={e => setQ(e.target.value)} aria-label="Search exercises" />
      <div className="tr-card tr-card-flush" style={{ maxHeight: 260, overflowY: 'auto', boxShadow: 'none', border: '1px solid #e1e1e1' }}>
        <ul className="tr-list">
          {filtered.map(l => (
            <li key={l.id} style={{ padding: 0 }}>
              <button onClick={() => onPick(l.id)} style={{ width: '100%', textAlign: 'left', padding: '12px 14px', background: 'none', border: 0, cursor: 'pointer' }}>
                {l.name} <span className="tr-muted tr-small">· {l.muscle_group}</span>
              </button>
            </li>
          ))}
          {!filtered.length && <li className="tr-muted tr-small">No matches. Add exercises in Program → Exercises.</li>}
        </ul>
      </div>
      <button className="tr-btn tr-btn-sm tr-btn-ghost" onClick={onCancel}>Cancel</button>
    </div>
  )
}

function NotesField({ value, onChange, placeholder }: { value: string | null; onChange: (v: string | null) => void; placeholder: string }) {
  const [v, setV] = useState(value ?? '')
  return (
    <textarea className="tr-textarea" placeholder={placeholder} value={v} aria-label={placeholder}
      onChange={e => { setV(e.target.value); onChange(e.target.value.trim() ? e.target.value : null) }} />
  )
}

function SessionNotes({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [open, setOpen] = useState(Boolean(value))
  if (!open) return <button className="tr-link-btn" onClick={() => setOpen(true)}>Add session notes</button>
  return <NotesField value={value} placeholder="Session notes" onChange={onChange} />
}

function DiscardButton({ onDiscard }: { onDiscard: () => void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button className="tr-link-btn" style={{ color: armed ? '#b3261e' : undefined }} onClick={() => (armed ? onDiscard() : setArmed(true))}>
      {armed ? 'Tap again to discard this empty workout' : 'Discard workout'}
    </button>
  )
}

function FinishSheet({ stats, date, onCancel, onComplete }: {
  stats: { done: number; total: number }; date: string; onCancel: () => void; onComplete: (r: RecoveryValue | null) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [value, setValue] = useState<RecoveryValue | null>(null)
  return (
    <div className="tr-sheet-backdrop" onClick={onCancel}>
      <div className="tr-sheet tr-stack" role="dialog" aria-modal="true" aria-label="Finish workout" onClick={e => e.stopPropagation()}>
        <div className="tr-between">
          <h2 className="tr-h2">Finish workout</h2>
          <button className="tr-btn tr-btn-sm tr-btn-ghost" onClick={onCancel}>Back</button>
        </div>
        <p className="tr-muted tr-small tr-num">
          {stats.done} of {stats.total} working sets done.{stats.done < stats.total ? ' Incomplete workouts are fine — what you logged still counts.' : ''}
        </p>
        <RecoveryForm date={date} onChange={setValue} compact />
        <button className="tr-btn tr-btn-primary tr-btn-lg tr-btn-block" disabled={busy}
          onClick={async () => { setBusy(true); await onComplete(value); setBusy(false) }}>
          {busy ? 'Saving…' : 'Complete workout'}
        </button>
      </div>
    </div>
  )
}
