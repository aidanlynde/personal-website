// Applies src/training/migrations/*.sql on backend startup (same pattern as the CRM's
// initDB). Each file runs once, in its own transaction, tracked in
// training_schema_migrations. A Postgres advisory lock serialises concurrent boots.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getPool } from './db'
import { hashPassword } from './password'
import { PROGRAM_START_DATE } from './seed/chicago-program'
import { seedChicagoProgram } from './seed/seed'

const DIR = join(__dirname, 'migrations')
const LOCK_KEY = 7_311_942_001 // arbitrary, stable

export async function runTrainingMigrations(log = console.log): Promise<number> {
  const client = await getPool().connect()
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY])
    await client.query(`CREATE TABLE IF NOT EXISTS training_schema_migrations (
      name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
    const applied = new Set((await client.query('SELECT name FROM training_schema_migrations')).rows.map(r => r.name))
    let count = 0
    for (const file of readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()) {
      if (applied.has(file)) continue
      await client.query('BEGIN')
      try {
        await client.query(readFileSync(join(DIR, file), 'utf8'))
        await client.query('INSERT INTO training_schema_migrations (name) VALUES ($1)', [file])
        await client.query('COMMIT')
        log(`[training] applied migration ${file}`)
        count++
      } catch (err) {
        await client.query('ROLLBACK')
        throw new Error(`[training] migration ${file} failed: ${(err as Error).message}`)
      }
    }
    return count
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined)
    client.release()
  }
}

/**
 * First run only: if no training user exists yet, create one and seed the Chicago program.
 * Password comes from TRAINING_ADMIN_PASSWORD, falling back to the CRM's ADMIN_PASSWORD
 * (already set on Railway). It's stored as a scrypt hash; change it any time in
 * Training → Settings — after that the two are independent. Never touches existing users.
 */
export async function bootstrapTrainingUser(log = console.log): Promise<void> {
  const client = await getPool().connect()
  try {
    const { rows } = await client.query('SELECT 1 FROM training_users LIMIT 1')
    if (rows.length) return
    const password = process.env.TRAINING_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD
    if (!password) {
      log('[training] no training user yet and no TRAINING_ADMIN_PASSWORD / ADMIN_PASSWORD set — skipping bootstrap')
      return
    }
    const username = (process.env.TRAINING_ADMIN_USERNAME || 'aidan').toLowerCase()
    const hash = await hashPassword(password, { enforcePolicy: false })
    const { rows: [user] } = await client.query(
      `INSERT INTO training_users (username, password_hash) VALUES ($1, $2)
       ON CONFLICT (username) DO NOTHING RETURNING id, timezone`, [username, hash])
    if (!user) return
    await seedChicagoProgram(client, user.id, PROGRAM_START_DATE)
    log(`[training] created user "${username}" (password from ${process.env.TRAINING_ADMIN_PASSWORD ? 'TRAINING_ADMIN_PASSWORD' : 'ADMIN_PASSWORD'}) and seeded the Chicago program`)
    if (password.length < 12) log('[training] that password is under 12 characters — change it in Training → Settings')
  } finally {
    client.release()
  }
}

/** Startup hook. Never throws: a training failure must not take the CRM down. */
export async function initTraining(): Promise<void> {
  try {
    const n = await runTrainingMigrations()
    console.log(n ? `[training] ${n} migration(s) applied` : '[training] schema up to date')
    await bootstrapTrainingUser()
  } catch (err) {
    console.error('[training] init failed — training endpoints will error until fixed:', err)
  }
}
