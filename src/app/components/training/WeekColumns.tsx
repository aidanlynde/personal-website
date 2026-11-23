'use client'

// Working sets per week (columns) with main-session adherence as a dot row underneath.
// Tap a column for its tooltip. The current, still-running week is drawn lighter.
import { BarElement, CategoryScale, Chart as ChartJS, LinearScale, Tooltip, type Plugin } from 'chart.js'
import { Bar } from 'react-chartjs-2'
import { formatDate } from '@training/dates'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip)

interface Week { start: string; sets: number; completedRequired: number; planned: number; current?: boolean }

const BLUE = '#2a78d6'
const BLUE_LIGHT = '#86b6ef'

// Value labels above each column stand in for a y-axis (keeps columns aligned with the dot row).
const valueLabels: Plugin<'bar'> = {
  id: 'trValueLabels',
  afterDatasetsDraw(chart) {
    const { ctx } = chart
    const meta = chart.getDatasetMeta(0)
    ctx.save()
    ctx.font = '600 11px system-ui, -apple-system, sans-serif'
    ctx.fillStyle = '#52514e'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    meta.data.forEach((bar, i) => {
      const v = chart.data.datasets[0].data[i] as number
      if (v) ctx.fillText(String(v), bar.x, bar.y - 3)
    })
    ctx.restore()
  },
}

export default function WeekColumns({ weeks }: { weeks: Week[] }) {
  if (!weeks.some(w => w.sets)) return <p className="tr-muted tr-small">Weekly totals appear once you log sets.</p>
  const label = (w: Week) => formatDate(w.start, { month: 'numeric', day: 'numeric' })
  return (
    <div className="tr-stack" style={{ gap: 6 }}>
      <div className="tr-chart tr-chart-sm">
        <Bar
          data={{
            labels: weeks.map(label),
            datasets: [{
              data: weeks.map(w => w.sets),
              backgroundColor: weeks.map(w => (w.current ? BLUE_LIGHT : BLUE)),
              borderRadius: { topLeft: 4, topRight: 4 },
              borderSkipped: 'bottom',
              maxBarThickness: 28,
              categoryPercentage: 0.8,
              barPercentage: 0.9,
            }],
          }}
          plugins={[valueLabels]}
          options={{
            responsive: true, maintainAspectRatio: false, animation: false,
            layout: { padding: { top: 16, left: 0, right: 0 } },
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: { display: false },
              tooltip: {
                displayColors: false,
                callbacks: {
                  title: items => `Week of ${formatDate(weeks[items[0].dataIndex].start, { month: 'short', day: 'numeric' })}${weeks[items[0].dataIndex].current ? ' (so far)' : ''}`,
                  label: c => {
                    const w = weeks[c.dataIndex]
                    return [`${w.sets} working sets`, `${w.completedRequired}/${w.planned} main sessions`]
                  },
                },
              },
            },
            scales: {
              x: { grid: { display: false }, border: { color: '#c3c2b7' }, ticks: { color: '#898781', maxRotation: 0, autoSkip: true, maxTicksLimit: 7, font: { size: 11 } } },
              y: { display: false, beginAtZero: true },
            },
          }}
        />
      </div>
      {/* Adherence row: one cell per week, aligned under its column (the chart has no y-axis). */}
      <div className="tr-adh-row" aria-label="Main sessions completed per week">
        {weeks.map(w => (
          <span key={w.start} title={`${w.completedRequired}/${w.planned}`} className={w.current ? 'tr-adh-current' : ''}>
            {Array.from({ length: w.planned }, (_, i) => <i key={i} data-on={i < w.completedRequired ? '' : undefined} />)}
          </span>
        ))}
      </div>
      <div className="tr-legend">
        <span><i style={{ background: BLUE }} aria-hidden />Working sets</span>
        <span><i className="tr-legend-dot" aria-hidden />Main sessions done</span>
        {weeks.some(w => w.current) && <span><i style={{ background: BLUE_LIGHT }} aria-hidden />This week so far</span>}
      </div>
    </div>
  )
}
