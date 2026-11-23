// Server-side bridge from the Next.js training pages to the Railway backend. Every protected
// page loads its data through here: the user's session cookie is forwarded and validated by
// the backend on each request; 401 → login, 404 → not found.
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import type { TrainingUser } from '@training/user'

export const TRAINING_API = (process.env.CRM_API_URL ?? process.env.NEXT_PUBLIC_CRM_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')

async function call(path: string): Promise<Response | null> {
  const cookie = cookies().get('training_session')
  if (!cookie) return null
  return fetch(`${TRAINING_API}/training${path}`, {
    headers: { Cookie: `training_session=${cookie.value}` },
    cache: 'no-store',
  })
}

export async function backend<T>(path: string): Promise<T> {
  const res = await call(path)
  if (!res || res.status === 401) redirect('/training/login')
  if (res.status === 404) notFound()
  if (!res.ok) throw new Error(`Training API error (${res.status})`)
  return (await res.json()) as T
}

/** Signed-in user, or null (no redirect) — used by the login page. */
export async function backendUser(): Promise<TrainingUser | null> {
  const res = await call('/auth/me')
  return res?.ok ? ((await res.json()) as TrainingUser) : null
}
