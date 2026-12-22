// Training API. Mounted at /training on the backend; the site proxies /api/training/* here
// (next.config rewrites) so the session cookie is first-party on the site's domain.
import { Router } from 'express'
import { query } from './db'
import { ConflictError } from './errors'
import { addDays, dayOfWeek, monthStart, todayIn } from './dates'
import { body, NotFoundError, noStore, sameOrigin, withUser } from './http'
import { DUMMY_HASH, hashPassword, verifyPassword } from './password'
import { clientIp, isLoginBlocked, LOGIN_WINDOW_MINUTES } from './rateLimit'
import {
  dashboardData, exerciseProgress, getMonthlyReport, getWeeklyReport, prioritySummaries, weeklyTotals,
} from './repo/analytics'
import {
  cloneProgram, createExercise, createSlot, createTemplate, deleteSlot, updateExercise, updateProgram, updateSlot, updateTemplate,
} from './repo/editor'
import { getActiveProgram, getExercise, getTemplates, listExercises, listPrograms } from './repo/program'
import {
  addSessionExercise, assertSessionOwner, deleteSet, getSessionDetail, inProgressSession, listSessions, sessionExerciseOwner, startSession,
  setSessionDayMode, substituteExercise, upsertSet,
} from './repo/sessions'
import { putCheckin, putRestDay, readinessFor, removeRestDay, restDaysBetween, REST_REASON_LABEL } from './repo/readiness'
import { getSession } from './session'
import {
  bool, date, has, isoTimestamp, num, oneOf, optBool, optNum, optOneOf, optStr, optUuid, str, uuid, ValidationError,
} from './validate'

const router = Router()
router.use(noStore)

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MODES = ['push', 'normal', 'reps', 'hold', 'light'] as const
const READINESS = ['fresh', 'normal', 'rundown'] as const
const REST_REASONS = ['pain', 'sick', 'tired', 'busy', 'planned'] as const

// ── Auth ────────────────────────────────────────────────────────────────────

router.post('/auth/login', async (req, res) => {
  if (!sameOrigin(req)) return void res.status(403).json({ error: 'Forbidden' })
  const b = (req.body ?? {}) as Record<string, unknown>
  const username = typeof b.username === 'string' ? b.username.trim().toLowerCase().slice(0, 64) : ''
  const password = typeof b.password === 'string' ? b.password.slice(0, 256) : ''
  if (!username || !password) return void res.status(400).json({ error: 'Username and password are required' })

  const ip = clientIp(req.headers)
  try {
    const [counts] = await query<{ ip_failures: number; global_failures: number }>(
      `SELECT COUNT(*) FILTER (WHERE ip = $1)::int AS ip_failures, COUNT(*)::int AS global_failures
       FROM training_login_attempts WHERE NOT success AND created_at > NOW() - make_interval(mins => $2)`,
      [ip, LOGIN_WINDOW_MINUTES],
    )
    if (isLoginBlocked({ ipFailures: counts.ip_failures, globalFailures: counts.global_failures })) {
      return void res.status(429).json({ error: `Too many attempts. Try again in ${LOGIN_WINDOW_MINUTES} minutes.` })
    }
    const [user] = await query<{ id: string; password_hash: string; session_epoch: number }>(
      'SELECT id, password_hash, session_epoch FROM training_users WHERE username = $1', [username])
    // Always hash so timing doesn't reveal whether the username exists.
    const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH)
    const success = Boolean(user && ok)
    await query('INSERT INTO training_login_attempts (ip, username, success) VALUES ($1, $2, $3)', [ip, username, success])
    await query("DELETE FROM training_login_attempts WHERE created_at < NOW() - INTERVAL '30 days'")
    if (!success) return void res.status(401).json({ error: 'Incorrect username or password' })

    const session = await getSession(req, res)
    session.userId = user.id
    session.epoch = user.session_epoch
    await session.save()
    res.json({ ok: true })
  } catch (err) {
    console.error('[training] login failed', err)
    res.status(500).json({ error: 'Server error' })
  }
})

router.post('/auth/logout', async (req, res) => {
  if (!sameOrigin(req)) return void res.status(403).json({ error: 'Forbidden' })
  const session = await getSession(req, res)
  session.destroy()
  res.json({ ok: true })
})

router.get('/auth/me', withUser(async (_req, _res, user) => user))

/** Change password, or (signOutEverywhere) just revoke other sessions. Bumps the session epoch. */
router.post('/auth/password', withUser(async (req, res, user) => {
  const b = body(req)
  const [row] = await query<{ password_hash: string }>('SELECT password_hash FROM training_users WHERE id = $1', [user.id])
  if (!(await verifyPassword(str(b.currentPassword, 'currentPassword', { max: 256 }), row.password_hash))) {
    res.status(403)
    return { error: 'Current password is incorrect' }
  }
  const hash = b.signOutEverywhere ? row.password_hash : await hashPassword(str(b.newPassword, 'newPassword', { min: 12, max: 256 }))
  const [updated] = await query<{ session_epoch: number }>(
    `UPDATE training_users SET password_hash = $2, session_epoch = session_epoch + 1, updated_at = NOW()
     WHERE id = $1 RETURNING session_epoch`, [user.id, hash])
  const session = await getSession(req, res)
  session.epoch = updated.session_epoch
  await session.save()
  return { ok: true }
}))

router.patch('/settings', withUser(async (req, _res, user) => {
  const b = body(req)
  if (has(b, 'unit')) {
    await query('UPDATE training_users SET unit = $2, updated_at = NOW() WHERE id = $1', [user.id, oneOf(b.unit, 'unit', ['lb', 'kg'] as const)])
  }
  if (has(b, 'timezone')) {
    const tz = str(b.timezone, 'timezone', { max: 64 })
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }) } catch { throw new ValidationError('Unknown timezone') }
    await query('UPDATE training_users SET timezone = $2, updated_at = NOW() WHERE id = $1', [user.id, tz])
  }
  return { ok: true }
}))

// ── Sessions & sets ─────────────────────────────────────────────────────────

router.get('/sessions', withUser(async (_req, _res, user) => ({ sessions: await listSessions(user.id, { limit: 100 }) })))

/** Start a workout. `id` is client-generated so a retried request can't create duplicates. */
router.post('/sessions', withUser(async (req, res, user) => {
  const b = body(req)
  const id = await startSession(user, {
    id: uuid(b.id, 'id'),
    templateId: optUuid(b.templateId, 'templateId'),
    date: b.date ? date(b.date, 'date') : todayIn(user.timezone),
    dayMode: optOneOf(b.dayMode, 'dayMode', DAY_MODES),
  })
  res.status(201)
  return { id }
}))

router.get('/sessions/:id', withUser(async (req, _res, user) => {
  const s = await getSessionDetail(user, uuid(req.params.id, 'id'))
  if (!s) throw new NotFoundError()
  return s
}))

router.patch('/sessions/:id', withUser(async (req, _res, user) => {
  const id = uuid(req.params.id, 'id')
  await assertSessionOwner(user.id, id)
  const b = body(req)
  const sets: string[] = []
  const vals: unknown[] = [id]
  if (has(b, 'status')) {
    const status = oneOf(b.status, 'status', ['in_progress', 'completed', 'abandoned'] as const)
    if (status === 'in_progress') {
      const open = await inProgressSession(user.id, id)
      if (open) throw new ConflictError(`Finish “${open.name}” before reopening this one.`, { inProgressId: open.id, inProgressName: open.name })
    }
    vals.push(status)
    sets.push(`status = $${vals.length}`)
    sets.push(status === 'completed' ? 'completed_at = COALESCE(completed_at, NOW())' : 'completed_at = NULL')
  }
  if (has(b, 'notes')) { vals.push(optStr(b.notes, 'notes', { max: 4000 })); sets.push(`notes = $${vals.length}`) }
  if (has(b, 'sessionDate')) { vals.push(date(b.sessionDate, 'sessionDate')); sets.push(`session_date = $${vals.length}`) }
  if (sets.length) await query(`UPDATE training_sessions SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`, vals)
  if (has(b, 'dayMode')) await setSessionDayMode(user, id, oneOf(b.dayMode, 'dayMode', DAY_MODES))
  return { ok: true }
}))

/** Permanently delete a session (used only to discard an empty/mistaken one). */
router.delete('/sessions/:id', withUser(async (req, _res, user) => {
  const rows = await query('DELETE FROM training_sessions WHERE id = $1 AND user_id = $2 RETURNING id', [uuid(req.params.id, 'id'), user.id])
  if (!rows.length) throw new NotFoundError()
  return { ok: true }
}))

router.post('/sessions/:id/exercises', withUser(async (req, res, user) => {
  const b = body(req)
  await addSessionExercise(user, uuid(req.params.id, 'id'), { id: uuid(b.id, 'id'), exerciseId: uuid(b.exerciseId, 'exerciseId') })
  res.status(201)
  return { ok: true }
}))

/** Notes, technique/pain flags, skip, or substitute (`exerciseId`). */
router.patch('/session-exercises/:id', withUser(async (req, _res, user) => {
  const id = uuid(req.params.id, 'id')
  if (!(await sessionExerciseOwner(user.id, id))) throw new NotFoundError()
  const b = body(req)
  if (has(b, 'exerciseId')) await substituteExercise(user, id, uuid(b.exerciseId, 'exerciseId'))
  const sets: string[] = []
  const vals: unknown[] = [id]
  const add = (col: string, v: unknown) => { vals.push(v); sets.push(`${col} = $${vals.length}`) }
  if (has(b, 'notes')) add('notes', optStr(b.notes, 'notes', { max: 2000 }))
  if (has(b, 'techniqueOk')) add('technique_ok', optBool(b.techniqueOk, 'techniqueOk'))
  if (has(b, 'painFlag')) add('pain_flag', bool(b.painFlag, 'painFlag'))
  if (has(b, 'skipped')) add('skipped', bool(b.skipped, 'skipped'))
  if (sets.length) await query(`UPDATE training_session_exercises SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`, vals)
  return { ok: true }
}))

router.delete('/session-exercises/:id', withUser(async (req, _res, user) => {
  const id = uuid(req.params.id, 'id')
  if (!(await sessionExerciseOwner(user.id, id))) throw new NotFoundError()
  await query('DELETE FROM training_session_exercises WHERE id = $1', [id])
  return { ok: true }
}))

/** Idempotent create-or-update of one set (safe to retry from the offline queue). */
router.put('/sets/:id', withUser(async (req, _res, user) => {
  const b = body(req)
  return upsertSet(user, {
    id: uuid(req.params.id, 'id'),
    sessionExerciseId: uuid(b.sessionExerciseId, 'sessionExerciseId'),
    setIndex: num(b.setIndex, 'setIndex', { min: 0, max: 100, integer: true }),
    kind: oneOf(b.kind, 'kind', ['warmup', 'working'] as const),
    weight: optNum(b.weight, 'weight', { min: 0, max: 2000 }),
    unit: oneOf(b.unit, 'unit', ['lb', 'kg'] as const),
    reps: optNum(b.reps, 'reps', { min: 0, max: 1000, integer: true }),
    rir: optNum(b.rir, 'rir', { min: 0, max: 10 }),
    completed: bool(b.completed, 'completed'),
    skipped: bool(b.skipped, 'skipped'),
    clientUpdatedAt: isoTimestamp(b.clientUpdatedAt, 'clientUpdatedAt'),
  })
}))

router.delete('/sets/:id', withUser(async (req, _res, user) => {
  await deleteSet(user, uuid(req.params.id, 'id'))
  return { ok: true }
}))

// ── Recovery ────────────────────────────────────────────────────────────────

/** Upsert the recovery check-in and/or sauna log for a date (one each per day). */
router.put('/recovery', withUser(async (req, _res, user) => {
  const b = body(req)
  const day = date(b.date, 'date')
  const sessionId = optUuid(b.sessionId, 'sessionId')
  if (sessionId) await assertSessionOwner(user.id, sessionId)

  if (b.recovery && typeof b.recovery === 'object') {
    const r = b.recovery as Record<string, unknown>
    await query(
      `INSERT INTO training_recovery_logs (user_id, session_id, log_date, energy, sleep, soreness, pain_note, cooldown, stretching, hydration, meal)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (user_id, log_date) DO UPDATE SET session_id = COALESCE(EXCLUDED.session_id, training_recovery_logs.session_id),
         energy = EXCLUDED.energy, sleep = EXCLUDED.sleep, soreness = EXCLUDED.soreness, pain_note = EXCLUDED.pain_note,
         cooldown = EXCLUDED.cooldown, stretching = EXCLUDED.stretching, hydration = EXCLUDED.hydration, meal = EXCLUDED.meal,
         updated_at = NOW()`,
      [user.id, sessionId, day,
        optOneOf(r.energy, 'energy', ['low', 'normal', 'high'] as const),
        optOneOf(r.sleep, 'sleep', ['poor', 'okay', 'good'] as const),
        optOneOf(r.soreness, 'soreness', ['low', 'moderate', 'high'] as const),
        optStr(r.painNote, 'painNote', { max: 1000 }),
        bool(r.cooldown ?? false, 'cooldown'), bool(r.stretching ?? false, 'stretching'),
        bool(r.hydration ?? false, 'hydration'), bool(r.meal ?? false, 'meal')],
    )
  }
  if (has(b, 'sauna')) {
    if (b.sauna === null) {
      await query('DELETE FROM training_sauna_logs WHERE user_id = $1 AND log_date = $2', [user.id, day])
    } else if (typeof b.sauna === 'object') {
      const s = b.sauna as Record<string, unknown>
      await query(
        `INSERT INTO training_sauna_logs (user_id, session_id, log_date, completed, duration_minutes, notes)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (user_id, log_date) DO UPDATE SET session_id = COALESCE(EXCLUDED.session_id, training_sauna_logs.session_id),
           completed = EXCLUDED.completed, duration_minutes = EXCLUDED.duration_minutes, notes = EXCLUDED.notes, updated_at = NOW()`,
        [user.id, sessionId, day, bool(s.completed ?? true, 'completed'),
          optNum(s.durationMinutes, 'durationMinutes', { min: 0, max: 120, integer: true }), optStr(s.notes, 'notes', { max: 1000 })],
      )
    }
  }
  return { ok: true }
}))

// ── Readiness & rest days ───────────────────────────────────────────────────

/** Today's readiness and resolved day mode. */
router.get('/readiness', withUser(async (req, _res, user) =>
  readinessFor(user.id, req.query.date ? date(req.query.date, 'date') : todayIn(user.timezone))))

/** One-tap daily check-in: readiness, an optional pain note, and/or a manual day-mode pick (null = use the suggestion). */
router.put('/checkin', withUser(async (req, _res, user) => {
  const b = body(req)
  const day = b.date ? date(b.date, 'date') : todayIn(user.timezone)
  const input: Parameters<typeof putCheckin>[2] = {}
  if (has(b, 'readiness')) input.readiness = optOneOf(b.readiness, 'readiness', READINESS)
  if (has(b, 'painNote')) input.painNote = optStr(b.painNote, 'painNote', { max: 1000 })
  if (has(b, 'dayMode')) input.dayMode = optOneOf(b.dayMode, 'dayMode', DAY_MODES)
  await putCheckin(user.id, day, input)
  return readinessFor(user.id, day)
}))

/** Mark a day as a deliberate rest day (with reason). Never counts as a missed session. */
router.put('/rest-days/:date', withUser(async (req, _res, user) => {
  const b = body(req)
  const day = date(req.params.date, 'date')
  await putRestDay(user.id, day, oneOf(b.reason, 'reason', REST_REASONS), optStr(b.note, 'note', { max: 1000 }))
  return readinessFor(user.id, day)
}))

router.delete('/rest-days/:date', withUser(async (req, _res, user) => {
  const day = date(req.params.date, 'date')
  await removeRestDay(user.id, day)
  return readinessFor(user.id, day)
}))

// ── Program editor ──────────────────────────────────────────────────────────

router.get('/exercises', withUser(async (req, _res, user) => ({ exercises: await listExercises(user.id, req.query.archived === '1') })))
router.post('/exercises', withUser(async (req, res, user) => { res.status(201); return { id: await createExercise(user, body(req)) } }))
/** Exercises are archived (archived: true) rather than deleted, so history is preserved. */
router.patch('/exercises/:id', withUser(async (req, _res, user) => { await updateExercise(user, uuid(req.params.id, 'id'), body(req)); return { ok: true } }))
router.post('/templates', withUser(async (req, res, user) => { res.status(201); return { id: await createTemplate(user, body(req)) } }))
/** Update fields, reorder exercises (exerciseOrder), or archive (archived: true). */
router.patch('/templates/:id', withUser(async (req, _res, user) => { await updateTemplate(user, uuid(req.params.id, 'id'), body(req)); return { ok: true } }))
router.post('/template-exercises', withUser(async (req, res, user) => { res.status(201); return { id: await createSlot(user, body(req)) } }))
router.patch('/template-exercises/:id', withUser(async (req, _res, user) => { await updateSlot(user, uuid(req.params.id, 'id'), body(req)); return { ok: true } }))
router.delete('/template-exercises/:id', withUser(async (req, _res, user) => { await deleteSlot(user, uuid(req.params.id, 'id')); return { ok: true } }))
/** Start a new training block from an existing program. */
router.post('/programs', withUser(async (req, res, user) => { res.status(201); return { id: await cloneProgram(user, body(req)) } }))
router.patch('/programs/:id', withUser(async (req, _res, user) => { await updateProgram(user, uuid(req.params.id, 'id'), body(req)); return { ok: true } }))

// ── Page data (fetched server-side by the Next.js pages, cookie forwarded) ────

router.get('/pages/dashboard', withUser(async (_req, _res, user) => ({ user, ...(await dashboardData(user)) })))

router.get('/pages/workout', withUser(async (_req, _res, user) => {
  const [inProgress] = await listSessions(user.id, { status: 'in_progress', limit: 1 })
  const program = await getActiveProgram(user.id)
  return {
    user,
    inProgressId: inProgress?.id ?? null,
    todayDow: dayOfWeek(todayIn(user.timezone)),
    templates: program ? await getTemplates(program.id) : [],
  }
}))

router.get('/pages/session/:id', withUser(async (req, _res, user) => {
  const [session, library] = await Promise.all([getSessionDetail(user, uuid(req.params.id, 'id')), listExercises(user.id)])
  if (!session) throw new NotFoundError()
  return { session, library: library.map(e => ({ id: e.id, name: e.name, muscle_group: e.muscle_group })) }
}))

router.get('/pages/history', withUser(async (_req, _res, user) => ({
  user,
  sessions: await listSessions(user.id, { limit: 200 }),
  restDays: (await restDaysBetween(user.id, addDays(todayIn(user.timezone), -400), todayIn(user.timezone)))
    .map(r => ({ ...r, label: REST_REASON_LABEL[r.reason] })),
})))

router.get('/pages/progress', withUser(async (_req, _res, user) => {
  const [priority, exercises, weeks] = await Promise.all([prioritySummaries(user), listExercises(user.id), weeklyTotals(user)])
  return { user, priority, exercises, weeks }
}))

router.get('/pages/progress/:exerciseId', withUser(async (req, _res, user) => {
  const exercise = await getExercise(user.id, uuid(req.params.exerciseId, 'exerciseId'))
  if (!exercise) throw new NotFoundError()
  return { user, exercise, progress: await exerciseProgress(user, exercise.id) }
}))

router.get('/pages/report', withUser(async (req, _res, user) => {
  const kind = req.query.kind === 'monthly' ? 'monthly' : 'weekly'
  const today = todayIn(user.timezone)
  const raw = String(req.query.date ?? '')
  const d = DATE_RE.test(raw) ? raw : today
  return kind === 'weekly'
    ? { user, today, date: d, kind, weekly: await getWeeklyReport(user, d) }
    : { user, today, date: d, kind, monthly: await getMonthlyReport(user, monthStart(d)) }
}))

router.get('/pages/program', withUser(async (_req, _res, user) => {
  const [program, programs, exercises, subs] = await Promise.all([
    getActiveProgram(user.id),
    listPrograms(user.id),
    listExercises(user.id, true),
    query<{ exercise_id: string; substitute_id: string }>(
      `SELECT s.exercise_id, s.substitute_id FROM training_exercise_substitutions s
       JOIN training_exercises e ON e.id = s.exercise_id WHERE e.user_id = $1`, [user.id]),
  ])
  return {
    program,
    programs: programs.map(p => ({ id: p.id, name: p.name, isActive: p.is_active, startedOn: p.started_on, endedOn: p.ended_on, version: p.version })),
    templates: program ? await getTemplates(program.id) : [],
    exercises: exercises.map(e => ({ ...e, substituteIds: subs.filter(s => s.exercise_id === e.id).map(s => s.substitute_id) })),
  }
}))

router.get('/pages/recovery', withUser(async (_req, _res, user) => {
  const day = todayIn(user.timezone)
  const [recovery] = await query('SELECT * FROM training_recovery_logs WHERE user_id = $1 AND log_date = $2', [user.id, day])
  const [sauna] = await query('SELECT * FROM training_sauna_logs WHERE user_id = $1 AND log_date = $2', [user.id, day])
  return { date: day, recovery: recovery ?? null, sauna: sauna ?? null, yesterday: addDays(day, -1) }
}))

export default router
