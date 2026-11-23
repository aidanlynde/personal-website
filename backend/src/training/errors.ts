/** 409 — the request conflicts with current state; `data` is returned alongside the message. */
export class ConflictError extends Error {
  constructor(message: string, public data: Record<string, unknown> = {}) {
    super(message)
  }
}

export class NotFoundError extends Error {
  constructor(what = 'Not found') {
    super(what)
  }
}
