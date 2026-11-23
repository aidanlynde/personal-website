'use client'

import { useMemo, useState } from 'react'
import { CategoryScale, Chart as ChartJS, Filler, LinearScale, LineElement, PointElement, Tooltip } from 'chart.js'
import { Line } from 'react-chartjs-2'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler)

interface Point { date: string; workingWeight: number; bestE1rm: number; volume: number; totalReps: number }

const METRICS = {
  e1rm: { label: 'Est. strength', get: (p: Point) => p.bestE1rm },
  weight: { label: 'Working load', get: (p: Point) => p.workingWeight },
  reps: { label: 'Total reps', get: (p: Point) => p.totalReps },
  volume: { label: 'Volume', get: (p: Point) => p.volume },
} as const

const RANGES = { '3m': 92, '6m': 183, '1y': 366, all: Infinity } as const

const BLUE = '#2a78d6'
const TREND = '#898781'

/** Rolling median of 3 — the same smoothing the plateau detector uses, so the dashed line is "the trend". */
function rollingMedian(xs: number[]) {
  return xs.map((_, i) => {
    if (i < 2) return null
    const w = [xs[i - 2], xs[i - 1], xs[i]].sort((a, b) => a - b)
    return w[1]
  })
}

export default function ProgressChart({ points, unit, isBodyweight }: { points: Point[]; unit: string; isBodyweight: boolean }) {
  const [metric, setMetric] = useState<keyof typeof METRICS>(isBodyweight ? 'reps' : 'e1rm')
  const [range, setRange] = useState<keyof typeof RANGES>('6m')

  const data = useMemo(() => {
    const last = points.at(-1)?.date
    const cutoff = last && RANGES[range] !== Infinity ? new Date(Date.parse(last) - RANGES[range] * 86400000).toISOString().slice(0, 10) : ''
    return points.filter(p => p.date >= cutoff)
  }, [points, range])

  if (points.length < 2) {
    return <p className="tr-muted tr-small">Log at least two sessions to see a chart.</p>
  }

  const m = METRICS[metric]
  // Pad the axis to ≥10% of the peak so day-to-day noise doesn't look like a dramatic swing.
  const values = data.map(m.get)
  const hi = Math.max(...values), lo = Math.min(...values)
  const pad = Math.max((hi - lo) * 0.15, hi * 0.05)
  const trend = rollingMedian(values)
  const showTrend = values.length >= 4
  return (
    <div className="tr-stack" style={{ gap: 10 }}>
      <div className="tr-between tr-wrap">
        <div className="tr-seg" role="group" aria-label="Metric">
          {(Object.keys(METRICS) as (keyof typeof METRICS)[]).filter(k => !(isBodyweight && k === 'e1rm')).map(k => (
            <button key={k} aria-pressed={metric === k} onClick={() => setMetric(k)}>{METRICS[k].label}</button>
          ))}
        </div>
        <div className="tr-seg" role="group" aria-label="Date range">
          {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map(k => (
            <button key={k} aria-pressed={range === k} onClick={() => setRange(k)}>{k}</button>
          ))}
        </div>
      </div>
      <div className="tr-chart">
        <Line
          data={{
            labels: data.map(p => p.date.slice(5).replace('-', '/')),
            datasets: [
              {
                label: m.label, data: values, borderColor: BLUE, backgroundColor: 'rgba(42,120,214,0.08)', fill: true,
                tension: 0.25, pointRadius: data.length > 30 ? 0 : 4, pointHoverRadius: 6, pointBackgroundColor: BLUE,
                pointBorderColor: '#fff', pointBorderWidth: 1.5, borderWidth: 2,
              },
              ...(showTrend ? [{
                label: 'Trend', data: trend, borderColor: TREND, borderDash: [5, 4], borderWidth: 2,
                pointRadius: 0, pointHoverRadius: 0, tension: 0.3, fill: false, spanGaps: true,
              }] : []),
            ],
          }}
          options={{
            responsive: true, maintainAspectRatio: false, animation: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { display: false },
              tooltip: {
                filter: c => c.datasetIndex === 0 || c.raw !== null,
                callbacks: { label: c => `${c.dataset.label}: ${Math.round(Number(c.raw) * 10) / 10}${metric === 'reps' ? '' : ` ${unit}`}` },
              },
            },
            scales: {
              x: { grid: { display: false }, border: { color: '#c3c2b7' }, ticks: { maxTicksLimit: 6, color: '#898781', maxRotation: 0 } },
              y: { grid: { color: '#ecebe6' }, border: { display: false }, ticks: { maxTicksLimit: 5, color: '#898781', precision: 0 }, suggestedMin: Math.max(0, lo - pad), suggestedMax: hi + pad },
            },
          }}
        />
      </div>
      <div className="tr-legend">
        <span><i style={{ background: BLUE }} aria-hidden />{m.label}</span>
        {showTrend && <span><i className="tr-legend-dash" aria-hidden />Trend (median of last 3)</span>}
      </div>
      {metric === 'e1rm' && <p className="tr-muted tr-small">Best set&apos;s estimated 1RM — an estimate, not a tested max.</p>}
    </div>
  )
}
