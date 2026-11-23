// Login throttling, backed by training_login_attempts so it works across serverless instances.
// Thresholds: per-IP stops online guessing from one client; the global cap protects the
// single account from a distributed attempt without locking the owner out for long.
export const LOGIN_WINDOW_MINUTES = 15
export const MAX_FAILURES_PER_IP = 5
export const MAX_FAILURES_GLOBAL = 25

export interface RateLimitInput {
  ipFailures: number
  globalFailures: number
}

export function isLoginBlocked({ ipFailures, globalFailures }: RateLimitInput): boolean {
  return ipFailures >= MAX_FAILURES_PER_IP || globalFailures >= MAX_FAILURES_GLOBAL
}

type HeaderBag = Headers | Record<string, string | string[] | undefined>

function header(h: HeaderBag, name: string): string | null {
  if (typeof (h as Headers).get === 'function') return (h as Headers).get(name)
  const v = (h as Record<string, string | string[] | undefined>)[name]
  return Array.isArray(v) ? v[0] ?? null : v ?? null
}

/** First forwarded hop = the browser (requests reach us via the site proxy, then Railway's edge). */
export function clientIp(headers: HeaderBag): string {
  const fwd = header(headers, 'x-forwarded-for')
  if (fwd) return fwd.split(',')[0].trim()
  return header(headers, 'x-real-ip') ?? 'unknown'
}
