import { hkdfSync } from 'node:crypto'
import type { Request, Response } from 'express'
import { getIronSession, type SessionOptions } from 'iron-session'
import { query } from './db'
import type { TrainingUser } from './user'

export type { TrainingUser }

export interface TrainingSessionData {
  userId?: string
  epoch?: number
}

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30 // 30 days, then re-authenticate

/**
 * Cookie-sealing key. Uses TRAINING_SESSION_SECRET if set; otherwise derives a separate
 * key from the CRM's existing SESSION_SECRET with HKDF (distinct "info" label), so no new
 * Railway variable is needed and the two systems never share key material directly.
 */
let cachedSecret: string | null = null
function sessionSecret(): string {
  if (cachedSecret) return cachedSecret
  const own = process.env.TRAINING_SESSION_SECRET
  if (own && own.length >= 32) return (cachedSecret = own)
  const base = process.env.SESSION_SECRET
  if (!base || base.length < 16) throw new Error('SESSION_SECRET (or TRAINING_SESSION_SECRET) must be set')
  cachedSecret = Buffer.from(hkdfSync('sha256', base, 'lynde-training', 'training-session-cookie-v1', 32)).toString('hex')
  return cachedSecret
}

function options(req: Request): SessionOptions {
  // Requests arrive via the site's /api/training proxy; mark the cookie Secure whenever
  // the original request was HTTPS.
  const proto = String(req.headers['x-forwarded-proto'] ?? '')
  return {
    password: sessionSecret(),
    cookieName: 'training_session',
    ttl: SESSION_TTL_SECONDS,
    cookieOptions: {
      httpOnly: true,
      secure: proto.includes('https') || process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    },
  }
}

export function getSession(req: Request, res: Response) {
  return getIronSession<TrainingSessionData>(req, res, options(req))
}

/** Validates the cookie against the database (user exists, session not revoked). */
export async function currentUser(req: Request, res: Response): Promise<TrainingUser | null> {
  const session = await getSession(req, res)
  if (!session.userId) return null
  const rows = await query<TrainingUser & { session_epoch: number }>(
    'SELECT id, username, unit, timezone, session_epoch FROM training_users WHERE id = $1',
    [session.userId],
  )
  const user = rows[0]
  if (!user || user.session_epoch !== session.epoch) return null
  return { id: user.id, username: user.username, unit: user.unit, timezone: user.timezone }
}
