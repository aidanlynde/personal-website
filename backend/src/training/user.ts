// Type-only module (no runtime deps) — safe to import from the Next.js frontend.
export interface TrainingUser {
  id: string
  username: string
  unit: 'lb' | 'kg'
  timezone: string
}
