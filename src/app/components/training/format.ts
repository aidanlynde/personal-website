import { formatWeight, type Unit } from '@training/units'

export function formatSets(sets: { weight: number | null; unit: Unit; reps: number | null }[], isBodyweight: boolean, measure: 'reps' | 'seconds' = 'reps'): string {
  if (!sets.length) return '—'
  const suffix = measure === 'seconds' ? 's' : ''
  const sameWeight = sets.every(s => s.weight === sets[0].weight)
  if (sameWeight) return `${formatWeight(sets[0].weight, sets[0].unit, isBodyweight)} — ${sets.map(s => `${s.reps ?? '–'}${suffix}`).join(' / ')}`
  return sets.map(s => `${formatWeight(s.weight, s.unit, isBodyweight)}×${s.reps ?? '–'}${suffix}`).join(', ')
}

export function restLabel(min: number, max: number): string {
  const f = (s: number) => (s % 60 === 0 ? `${s / 60}` : `${Math.round((s / 60) * 10) / 10}`)
  if (max < 60) return `${max} s`
  if (min === max) return `${f(max)} min`
  if (min < 60) return `${min} s–${f(max)} min`
  return `${f(min)}–${f(max)} min`
}

export function duration(startIso: string, endIso: string | null): string {
  if (!endIso) return ''
  const mins = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60000)
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`
}
