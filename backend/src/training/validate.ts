// Minimal input validation helpers (no schema library needed for this surface area).
export class ValidationError extends Error {}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

type Body = Record<string, unknown>

export function uuid(v: unknown, field: string): string {
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw new ValidationError(`${field} must be a UUID`)
  return v.toLowerCase()
}

export function optUuid(v: unknown, field: string): string | null {
  return v === null || v === undefined || v === '' ? null : uuid(v, field)
}

export function str(v: unknown, field: string, { max = 2000, min = 0 } = {}): string {
  if (typeof v !== 'string') throw new ValidationError(`${field} must be a string`)
  const t = v.trim()
  if (t.length < min) throw new ValidationError(`${field} is required`)
  if (t.length > max) throw new ValidationError(`${field} is too long`)
  return t
}

export function optStr(v: unknown, field: string, opts?: { max?: number }): string | null {
  if (v === null || v === undefined) return null
  const s = str(v, field, opts)
  return s === '' ? null : s
}

export function num(v: unknown, field: string, { min = -Infinity, max = Infinity, integer = false } = {}): number {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new ValidationError(`${field} must be a number`)
  if (integer && !Number.isInteger(n)) throw new ValidationError(`${field} must be a whole number`)
  if (n < min || n > max) throw new ValidationError(`${field} must be between ${min} and ${max}`)
  return n
}

export function optNum(v: unknown, field: string, opts?: { min?: number; max?: number; integer?: boolean }): number | null {
  return v === null || v === undefined || v === '' ? null : num(v, field, opts)
}

export function bool(v: unknown, field: string): boolean {
  if (typeof v !== 'boolean') throw new ValidationError(`${field} must be true or false`)
  return v
}

export function optBool(v: unknown, field: string): boolean | null {
  return v === null || v === undefined ? null : bool(v, field)
}

export function oneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    throw new ValidationError(`${field} must be one of: ${allowed.join(', ')}`)
  }
  return v as T
}

export function optOneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T | null {
  return v === null || v === undefined || v === '' ? null : oneOf(v, field, allowed)
}

export function date(v: unknown, field: string): string {
  if (typeof v !== 'string' || !DATE_RE.test(v) || Number.isNaN(Date.parse(v))) {
    throw new ValidationError(`${field} must be a YYYY-MM-DD date`)
  }
  return v
}

export function isoTimestamp(v: unknown, field: string): string {
  if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw new ValidationError(`${field} must be a timestamp`)
  return new Date(v).toISOString()
}

/** True when the key is present in the body (so PATCH can distinguish "unset" from "omitted"). */
export function has(body: Body, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key)
}
