export type Unit = 'lb' | 'kg'

export const LB_PER_KG = 2.2046226218

export function convert(weight: number, from: Unit, to: Unit): number {
  if (from === to) return weight
  return from === 'kg' ? weight * LB_PER_KG : weight / LB_PER_KG
}

/** Round to the nearest achievable equipment increment (e.g. 5 lb for a barbell). */
export function roundToIncrement(weight: number, increment: number): number {
  if (increment <= 0) return Math.round(weight * 100) / 100
  return Math.round(Math.round(weight / increment) * increment * 100) / 100
}

export function formatWeight(weight: number | null | undefined, unit: Unit, isBodyweight = false): string {
  if (weight === null || weight === undefined) return '—'
  const w = Number.isInteger(weight) ? String(weight) : weight.toFixed(1).replace(/\.0$/, '')
  if (isBodyweight) return weight === 0 ? 'BW' : `BW+${w} ${unit}`
  return `${w} ${unit}`
}
