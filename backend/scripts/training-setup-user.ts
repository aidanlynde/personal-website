// Create a training user or reset its password (and seed the Chicago program once).
// Normally not needed — the backend bootstraps the first user on startup.
// Usage (from backend/): npm run training:setup-user -- <username>
// Password: hidden prompt, or TRAINING_SETUP_PASSWORD for automation. Stored as scrypt hash.
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { getPool } from '../src/training/db'
import { runTrainingMigrations } from '../src/training/migrate'
import { hashPassword } from '../src/training/password'
import { PROGRAM_START_DATE } from '../src/training/seed/chicago-program'
import { seedChicagoProgram } from '../src/training/seed/seed'

function promptHidden(question: string): Promise<string> {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    const out = rl as unknown as { _writeToOutput: (s: string) => void }
    let muted = false
    out._writeToOutput = (s: string) => { if (!muted) process.stdout.write(s) }
    rl.question(question, answer => { rl.close(); process.stdout.write('\n'); resolve(answer) })
    muted = true
  })
}

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  const username = (process.argv[2] ?? '').trim().toLowerCase()
  if (!/^[a-z0-9._-]{2,40}$/.test(username)) throw new Error('Usage: npm run training:setup-user -- <username>')
  let password = process.env.TRAINING_SETUP_PASSWORD ?? ''
  if (!password) {
    password = await promptHidden('New password (min 12 chars): ')
    if (password !== (await promptHidden('Confirm password: '))) throw new Error('Passwords do not match')
  }
  const hash = await hashPassword(password)
  await runTrainingMigrations()
  const client = await getPool().connect()
  try {
    const { rows: [user] } = await client.query(
      `INSERT INTO training_users (username, password_hash) VALUES ($1, $2)
       ON CONFLICT (username) DO UPDATE
         SET password_hash = EXCLUDED.password_hash, session_epoch = training_users.session_epoch + 1, updated_at = NOW()
       RETURNING id, timezone, (xmax = 0) AS inserted`,
      [username, hash],
    )
    console.log(user.inserted ? `created user ${username}` : `password reset for ${username} (existing sessions revoked)`)
    console.log((await seedChicagoProgram(client, user.id, PROGRAM_START_DATE)) ? 'seeded Chicago program' : 'program already exists — seed skipped')
  } finally {
    client.release()
    await getPool().end()
  }
}

main().catch(err => { console.error(err.message); process.exit(1) })
