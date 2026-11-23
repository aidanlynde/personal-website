'use client'

// Browser-side helpers: API calls, ids, and the offline write queue.

/** UUID v4 that also works outside secure contexts (e.g. testing over LAN http). */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto && typeof crypto.randomUUID === 'function') {
    try { return crypto.randomUUID() } catch { /* insecure context */ }
  }
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: Record<string, unknown> = {}) { super(message) }
}

export async function api<T = unknown>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new ApiError('You appear to be offline.', 0)
  }
  if (res.status === 401) {
    window.location.href = '/training/login'
    throw new ApiError('Signed out', 401)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${res.status})`, res.status, data as Record<string, unknown>)
  return data as T
}

// ── Offline write queue ─────────────────────────────────────────────────────
// Writes are queued in localStorage and flushed in order. Ops sharing a `key` are
// coalesced (the newest body replaces the older one in place), so typing "135"
// sends one request. Every queued endpoint is idempotent (PUT by client id / PATCH),
// so retries after a dropped connection are safe. 4xx responses are dropped and
// reported; network failures stay queued until the connection returns.

export interface QueuedOp {
  key: string
  method: 'PUT' | 'PATCH' | 'DELETE'
  url: string
  body?: unknown
}

export type SyncState = { pending: number; status: 'idle' | 'saving' | 'offline' | 'error'; error?: string }

const STORAGE_KEY = 'training-queue-v1'
let ops: QueuedOp[] = []
let loaded = false
let flushing = false
let timer: ReturnType<typeof setTimeout> | null = null
let state: SyncState = { pending: 0, status: 'idle' }
const listeners = new Set<(s: SyncState) => void>()

function load() {
  if (loaded || typeof window === 'undefined') return
  loaded = true
  try {
    ops = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  } catch {
    ops = []
  }
  window.addEventListener('online', () => flushNow())
  setInterval(() => { if (ops.length) flushNow() }, 15000)
}

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ops)) } catch { /* storage full/unavailable */ }
}

function emit(next: Partial<SyncState>) {
  state = { ...state, ...next, pending: ops.length }
  listeners.forEach(l => l(state))
}

export function subscribeSync(fn: (s: SyncState) => void): () => void {
  load()
  listeners.add(fn)
  fn({ ...state, pending: ops.length })
  return () => { listeners.delete(fn) }
}

export function pendingOps(): QueuedOp[] {
  load()
  return ops.slice()
}

export function enqueue(op: QueuedOp, delayMs = 600) {
  load()
  const i = ops.findIndex(o => o.key === op.key)
  if (i >= 0) ops[i] = op
  else ops.push(op)
  persist()
  emit({ status: state.status === 'offline' ? 'offline' : 'saving' })
  if (timer) clearTimeout(timer)
  timer = setTimeout(flushNow, delayMs)
}

export async function flushNow(): Promise<void> {
  load()
  if (flushing) return
  flushing = true
  try {
    while (ops.length) {
      const op = ops[0]
      emit({ status: 'saving' })
      let res: Response
      try {
        res = await fetch(op.url, {
          method: op.method,
          headers: op.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
          body: op.body !== undefined ? JSON.stringify(op.body) : undefined,
          credentials: 'same-origin',
        })
      } catch {
        emit({ status: 'offline' })
        return
      }
      if (res.status === 401) {
        // Keep the queue; it flushes after signing back in.
        emit({ status: 'error', error: 'Signed out — sign in again to sync.' })
        return
      }
      if (res.status >= 500) {
        emit({ status: 'error', error: 'Server error — will retry.' })
        return
      }
      // Success, or a 4xx that retrying can't fix: drop the op (only if it wasn't replaced meanwhile).
      if (ops[0] === op) ops.shift()
      else ops = ops.filter(o => o !== op)
      persist()
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        emit({ status: 'error', error: (data as { error?: string }).error ?? 'A change could not be saved.' })
        continue
      }
    }
    emit({ status: 'idle', error: undefined })
  } finally {
    flushing = false
  }
}
