import { createHash } from 'crypto'
import { Router } from 'express'
import { auth } from '../middleware/auth'
import { query } from '../lib/db'
import { clientIp } from '../training/rateLimit'

// Newsletter signups: a plain email list, nothing is sent yet.
// POST /newsletter/subscribe is public (reached through the site's /api/newsletter proxy);
// GET /newsletter/subscribers is CRM-only.

const router = Router()

const MAX_SIGNUPS_PER_IP_PER_HOUR = 5
// Deliberately loose: one "@", a dot in the domain, no spaces. Real validation is the inbox.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function initNewsletter(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT NOT NULL,
      source TEXT,
      ip_hash TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS newsletter_subscribers_email_idx
      ON newsletter_subscribers (LOWER(email))
  `)
  await query(`
    CREATE INDEX IF NOT EXISTS newsletter_subscribers_ip_idx
      ON newsletter_subscribers (ip_hash, created_at DESC)
  `)
}

/** Only a salted hash of the IP is kept, and only to throttle repeated signups. */
function hashIp(ip: string): string {
  return createHash('sha256')
    .update(`${process.env.SESSION_SECRET ?? ''}:newsletter:${ip}`)
    .digest('hex')
    .slice(0, 32)
}

router.post('/subscribe', async (req, res) => {
  const body = (req.body ?? {}) as { email?: unknown; source?: unknown; company?: unknown }

  // Honeypot: the form has a hidden "company" field people never see. Bots fill it in;
  // pretend success so they don't retry.
  if (typeof body.company === 'string' && body.company.trim() !== '') {
    res.json({ ok: true })
    return
  }

  const email = typeof body.email === 'string' ? body.email.trim() : ''
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' })
    return
  }
  const source = typeof body.source === 'string' ? body.source.slice(0, 64) : null

  try {
    const ipHash = hashIp(clientIp(req.headers))
    const [{ count }] = await query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM newsletter_subscribers
        WHERE ip_hash = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
      [ipHash]
    )
    if (parseInt(count, 10) >= MAX_SIGNUPS_PER_IP_PER_HOUR) {
      res.status(429).json({ error: 'Too many signups from this connection. Try again later.' })
      return
    }

    // Signing up twice is fine; the second time is a no-op and still reports success.
    await query(
      `INSERT INTO newsletter_subscribers (email, source, ip_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT ((LOWER(email))) DO NOTHING`,
      [email, source, ipHash]
    )
    res.json({ ok: true })
  } catch (err) {
    console.error('newsletter subscribe failed', err)
    res.status(500).json({ error: 'Something went wrong. Please try again.' })
  }
})

router.get('/subscribers', auth, async (_req, res) => {
  try {
    const subscribers = await query<{ id: string; email: string; source: string | null; created_at: string }>(
      `SELECT id, email, source, created_at FROM newsletter_subscribers ORDER BY created_at DESC`
    )
    res.json({ subscribers, total: subscribers.length })
  } catch (err) {
    console.error('newsletter list failed', err)
    res.status(500).json({ error: 'Failed to load subscribers' })
  }
})

export default router
