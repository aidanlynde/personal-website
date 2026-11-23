// Integration tests for authentication and protected data access.
// Runs against a live dev server + its database:
//   (from backend/) TRAINING_TEST_URL=http://localhost:3000 npm run test:training:api   — URL of the Next.js site
// Creates two throwaway users directly in the DB and deletes them afterwards.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { hashPassword } from './password'
import { seedChicagoProgram } from './seed/seed'

const BASE = process.env.TRAINING_TEST_URL
const skip = !BASE && 'set TRAINING_TEST_URL to run API tests'
if (existsSync('.env')) process.loadEnvFile('.env')

const PW = 'integration-test-password'
const users = { a: `itest-a-${Date.now()}`, b: `itest-b-${Date.now()}` }
let db: pg.Client
const cookies: Record<string, string> = {}

async function req(path: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) {
  const res = await fetch(BASE + path, {
    method: init.method ?? 'GET',
    redirect: 'manual',
    headers: { ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init.cookie ? { Cookie: init.cookie } : {}), ...init.headers },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
  return res
}

async function login(username: string, password = PW, ip = `198.51.100.${Math.floor(Math.random() * 200)}`) {
  const res = await req('/api/training/auth/login', { method: 'POST', body: { username, password }, headers: { 'x-forwarded-for': ip } })
  return { res, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' }
}

before(async () => {
  if (skip) return
  db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const hash = await hashPassword(PW)
  for (const u of Object.values(users)) await db.query('INSERT INTO training_users (username, password_hash) VALUES ($1, $2)', [u, hash])
  cookies.a = (await login(users.a)).cookie
  cookies.b = (await login(users.b)).cookie
})

after(async () => {
  if (skip) return
  await db.query('DELETE FROM training_users WHERE username = ANY($1)', [Object.values(users)])
  await db.query("DELETE FROM training_login_attempts WHERE ip LIKE '198.51.100.%' OR ip LIKE '203.0.113.%'")
  await db.end()
})

test('unauthenticated page requests redirect to login', { skip }, async () => {
  for (const path of ['/training', '/training/workout', '/training/history', '/training/progress', '/training/program', '/training/settings']) {
    const res = await req(path)
    assert.equal(res.status, 307, path)
    assert.match(res.headers.get('location') ?? '', /\/training\/login$/)
    assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/)
  }
})

test('unauthenticated and forged-cookie API requests get 401', { skip }, async () => {
  assert.equal((await req('/api/training/sessions')).status, 401)
  assert.equal((await req('/api/training/sessions', { cookie: 'training_session=Fe26.2**forged' })).status, 401)
  assert.equal((await req('/api/training/sets/' + randomUUID(), { method: 'PUT', body: {} })).status, 401)
})

test('login cookie is HttpOnly + SameSite and wrong passwords are rejected', { skip }, async () => {
  const { res } = await login(users.a)
  const set = res.headers.get('set-cookie') ?? ''
  assert.match(set, /HttpOnly/i)
  assert.match(set, /SameSite=Lax/i)
  assert.equal((await login(users.a, 'wrong-password-123')).res.status, 401)
  assert.equal((await login('no-such-user', 'whatever-password')).res.status, 401)
})

test('authenticated user can read their own data', { skip }, async () => {
  assert.equal((await req('/api/training/sessions', { cookie: cookies.a })).status, 200)
  const page = await req('/training/settings', { cookie: cookies.a })
  assert.equal(page.status, 200)
})

test("one user cannot read or modify another user's records", { skip }, async () => {
  const sid = randomUUID()
  assert.equal((await req('/api/training/sessions', { method: 'POST', cookie: cookies.a, body: { id: sid, templateId: null } })).status, 201)
  const exRes = await req('/api/training/exercises', { method: 'POST', cookie: cookies.a, body: { name: 'Test Lift' } })
  const { id: exerciseId } = (await exRes.json()) as { id: string }
  const seId = randomUUID()
  assert.equal((await req(`/api/training/sessions/${sid}/exercises`, { method: 'POST', cookie: cookies.a, body: { id: seId, exerciseId } })).status, 201)

  // B: read, patch, delete, add sets — all must fail without leaking existence.
  assert.equal((await req(`/api/training/sessions/${sid}`, { cookie: cookies.b })).status, 404)
  assert.equal((await req(`/api/training/sessions/${sid}`, { method: 'PATCH', cookie: cookies.b, body: { status: 'abandoned' } })).status, 404)
  assert.equal((await req(`/api/training/sessions/${sid}`, { method: 'DELETE', cookie: cookies.b })).status, 404)
  assert.equal((await req(`/api/training/session-exercises/${seId}`, { method: 'PATCH', cookie: cookies.b, body: { notes: 'x' } })).status, 404)
  const setBody = { sessionExerciseId: seId, setIndex: 9, kind: 'working', weight: 1, unit: 'lb', reps: 1, rir: null, completed: true, skipped: false, clientUpdatedAt: new Date().toISOString() }
  assert.equal((await req(`/api/training/sets/${randomUUID()}`, { method: 'PUT', cookie: cookies.b, body: setBody })).status, 404)
  assert.equal((await req(`/api/training/exercises/${exerciseId}`, { method: 'PATCH', cookie: cookies.b, body: { name: 'pwned' } })).status, 404)
  assert.equal((await req(`/training/workout/${sid}`, { cookie: cookies.b })).status, 404)

  // B's lists never include A's data.
  const list = (await (await req("/api/training/sessions", { cookie: cookies.b })).json()) as { sessions: unknown[] }
  assert.equal(list.sessions.length, 0)
  const s = (await (await req(`/api/training/sessions/${sid}`, { cookie: cookies.a })).json()) as { status: string }
  assert.equal(s.status, 'in_progress')
})

test('cross-origin mutations are refused', { skip }, async () => {
  const res = await req('/api/training/settings', { method: 'PATCH', cookie: cookies.a, body: { unit: 'kg' }, headers: { Origin: 'https://evil.example' } })
  // Rejected by the backend's CORS middleware (or the training Origin check behind it).
  assert.ok(res.status === 403 || res.status === 500, `expected rejection, got ${res.status}`)
  const me = (await (await req('/api/training/auth/me', { cookie: cookies.a })).json()) as { unit: string }
  assert.equal(me.unit, 'lb') // the change did not apply
})

test('repeated failed logins are rate limited per IP', { skip }, async () => {
  const ip = `203.0.113.${Math.floor(Math.random() * 200)}`
  for (let i = 0; i < 5; i++) assert.equal((await login(users.b, 'wrong-password-123', ip)).res.status, 401)
  assert.equal((await login(users.b, PW, ip)).res.status, 429) // even the right password is blocked
})

test('password change revokes existing sessions; logout clears the cookie', { skip }, async () => {
  const other = (await login(users.a)).cookie
  const res = await req('/api/training/auth/password', { method: 'POST', cookie: cookies.a, body: { currentPassword: PW, signOutEverywhere: true } })
  assert.equal(res.status, 200)
  const reissued = res.headers.get('set-cookie')?.split(';')[0] ?? ''
  assert.equal((await req('/api/training/sessions', { cookie: other })).status, 401) // old session revoked
  assert.equal((await req('/api/training/sessions', { cookie: reissued })).status, 200) // current device keeps working
  const out = await req('/api/training/auth/logout', { method: 'POST', cookie: reissued })
  assert.match(out.headers.get('set-cookie') ?? '', /training_session=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i)
})

test('only one workout can be in progress: re-start resumes, a different one conflicts, empty ones are replaced', { skip }, async () => {
  const cookie = (await login(users.b)).cookie // fresh login: other tests revoke earlier sessions
  const { rows: [u] } = await db.query('SELECT id FROM training_users WHERE username = $1', [users.b])
  await seedChicagoProgram(db, u.id, '2026-12-07')
  const { rows: [tpl] } = await db.query(
    `SELECT t.id FROM training_workout_templates t JOIN training_programs p ON p.id = t.program_id WHERE p.user_id = $1 LIMIT 1`, [u.id])
  const { rows: [ex] } = await db.query('SELECT id FROM training_exercises WHERE user_id = $1 AND NOT is_bodyweight LIMIT 1', [u.id])
  const start = async (templateId: string | null) => {
    const res = await req('/api/training/sessions', { method: 'POST', cookie, body: { id: randomUUID(), templateId } })
    return { status: res.status, data: await res.json() as { id?: string; inProgressId?: string } }
  }

  const first = await start(null)
  assert.equal(first.status, 201)
  // Same workout again (stale screen / double tap) → the open one is resumed, no duplicate.
  assert.equal((await start(null)).data.id, first.data.id)

  // Log one completed set, then try to start a different workout → 409 pointing at the open one.
  await req(`/api/training/sessions/${first.data.id}/exercises`, { method: 'POST', cookie, body: { id: randomUUID(), exerciseId: ex.id } })
  const detail = await (await req(`/api/training/sessions/${first.data.id}`, { cookie })).json() as { exercises: { id: string }[] }
  const set = await req(`/api/training/sets/${randomUUID()}`, { method: 'PUT', cookie, body: {
    sessionExerciseId: detail.exercises[0].id, setIndex: 0, kind: 'working', weight: 100, unit: 'lb', reps: 10, rir: null,
    completed: true, skipped: false, clientUpdatedAt: new Date().toISOString() } })
  assert.equal(set.status, 200)
  const conflict = await start(tpl.id)
  assert.equal(conflict.status, 409)
  assert.equal(conflict.data.inProgressId, first.data.id)

  // Finish it → the other workout starts; reopening the finished one now conflicts.
  assert.equal((await req(`/api/training/sessions/${first.data.id}`, { method: 'PATCH', cookie, body: { status: 'completed' } })).status, 200)
  const second = await start(tpl.id)
  assert.equal(second.status, 201)
  assert.equal((await req(`/api/training/sessions/${first.data.id}`, { method: 'PATCH', cookie, body: { status: 'in_progress' } })).status, 409)

  // An open session with nothing logged is replaced (marked abandoned) by a different start.
  const third = await start(null)
  assert.equal(third.status, 201)
  assert.notEqual(third.data.id, second.data.id)
  const { rows: open } = await db.query("SELECT id FROM training_sessions WHERE user_id = $1 AND status = 'in_progress'", [u.id])
  assert.deepEqual(open.map(r => r.id), [third.data.id])
})
