import type { NextFunction, Request, Response } from 'express'
import { ConflictError, NotFoundError } from './errors'
import { currentUser, type TrainingUser } from './session'
import { ValidationError } from './validate'

export { NotFoundError }

export type Body = Record<string, unknown>

function allowedOrigins(): string[] {
  return (process.env.CORS_ORIGIN ?? 'http://localhost:3000').split(',').map(o => o.trim()).filter(Boolean)
}

/**
 * CSRF defence in depth (the cookie is already SameSite=Lax): state-changing requests that
 * carry an Origin header must come from the site itself (the CORS_ORIGIN list).
 */
export function sameOrigin(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true
  const origin = req.headers.origin
  if (!origin) return true
  return allowedOrigins().includes(origin)
}

export function noStore(_req: Request, res: Response, next: NextFunction) {
  res.set('Cache-Control', 'private, no-store')
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  next()
}

export function body(req: Request): Body {
  const b = req.body
  if (b && typeof b === 'object' && !Array.isArray(b)) return b as Body
  throw new ValidationError('Expected a JSON object body')
}

type Handler = (req: Request, res: Response, user: TrainingUser) => Promise<unknown>

/**
 * Wraps a route: authenticates against the DB-backed session on every call, then maps
 * validation / not-found / unexpected errors to JSON. Returned values are sent as JSON.
 */
export function withUser(handler: Handler) {
  return async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return void res.status(403).json({ error: 'Forbidden' })
    let user: TrainingUser | null
    try {
      user = await currentUser(req, res)
    } catch (err) {
      console.error('[training] auth check failed', err)
      return void res.status(500).json({ error: 'Server error' })
    }
    if (!user) return void res.status(401).json({ error: 'Unauthorized' })
    try {
      const out = await handler(req, res, user)
      if (!res.headersSent) res.status(res.statusCode === 200 ? 200 : res.statusCode).json(out ?? { ok: true })
    } catch (err) {
      if (err instanceof ValidationError) return void res.status(400).json({ error: err.message })
      if (err instanceof NotFoundError) return void res.status(404).json({ error: err.message })
      if (err instanceof ConflictError) return void res.status(409).json({ error: err.message, ...err.data })
      console.error('[training] request failed', err)
      if (!res.headersSent) res.status(500).json({ error: 'Server error' })
    }
  }
}
