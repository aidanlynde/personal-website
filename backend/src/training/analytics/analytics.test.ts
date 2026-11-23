import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adherence, detectPRs, monthlyReport, weeklyReport, type SessionMeta } from './index'
import { normalizePerformance, type Performance } from '../progression'
import { addDays } from '../dates'

function perf(id: string, exerciseId: string, date: string, weight: number, reps: number[]): Performance {
  return normalizePerformance({
    sessionId: id, date, exerciseId, equipmentKey: 'default', isBodyweight: false, plannedSets: reps.length,
    repMin: 6, repMax: 10, techniqueOk: null, painFlag: false,
    sets: reps.map(r => ({ kind: 'working', weight, unit: 'lb', reps: r, rir: null, completed: true, skipped: false })),
  }, 'lb')!
}

const session = (id: string, date: string, templateId: string | null, isRequired = true, status: SessionMeta['status'] = 'completed'): SessionMeta =>
  ({ id, date, name: id, templateId, isRequired, kind: 'lifting', status })

test('PRs: first session is a baseline, later heavier loads and rep records are flagged', () => {
  const prs = detectPRs([
    perf('a', 'row', '2026-01-05', 135, [10, 9, 8, 8]),
    perf('b', 'row', '2026-01-12', 135, [11, 10, 9, 9]),
    perf('c', 'row', '2026-01-19', 140, [8, 8, 8, 7]),
  ])
  assert.ok(!prs.some(p => p.sessionId === 'a'))
  assert.ok(prs.some(p => p.sessionId === 'b' && p.kind === 'reps' && p.value === 11))
  assert.ok(prs.some(p => p.sessionId === 'c' && p.kind === 'load' && p.value === 140))
})

test('adherence: optional sessions never count against the plan; weekend session counts once', () => {
  const perfs = [perf('mon', 'row', '2026-01-05', 135, [8])]
  const sessions = [
    session('mon', '2026-01-05', 't-mon'),
    session('tue', '2026-01-06', 't-tue'),
    session('fri', '2026-01-09', 't-fri', false),
    session('sat', '2026-01-10', 't-sat'),
    session('sun', '2026-01-11', 't-sat'), // repeated weekend session
  ]
  const a = adherence(sessions, perfs, 4)
  assert.equal(a.completedRequired, 3)
  assert.equal(a.completedOptional, 1)
  assert.equal(a.pct, 75)
  // Skipping Friday entirely gives the same score.
  assert.equal(adherence(sessions.filter(s => s.id !== 'fri'), perfs, 4).pct, 75)
})

test('adherence: a paused session with logged sets counts; an empty one does not', () => {
  const perfs = [perf('p', 'row', '2026-01-05', 135, [8])]
  assert.equal(adherence([session('p', '2026-01-05', 't1', true, 'in_progress')], perfs, 4).completedRequired, 1)
  assert.equal(adherence([session('q', '2026-01-05', 't1', true, 'in_progress')], perfs, 4).completedRequired, 0)
})

test('weekly report: improvements, volume by muscle and focus', () => {
  const history = [
    perf('w0', 'row', '2026-01-05', 135, [10, 9, 8, 8]),
    perf('w1', 'row', '2026-01-12', 135, [10, 10, 9, 9]),
    perf('w1', 'calf', '2026-01-12', 200, [12, 12, 12, 12]),
  ]
  const r = weeklyReport({
    start: '2026-01-12', end: '2026-01-18',
    sessions: [session('w1', '2026-01-12', 't-mon')],
    perfsInPeriod: history.filter(p => p.date >= '2026-01-12'),
    historyToEnd: history,
    exercises: [
      { id: 'row', name: 'Row', muscleGroup: 'back', isPriority: true, isBodyweight: false },
      { id: 'calf', name: 'Calf', muscleGroup: 'calves', isPriority: true, isBodyweight: false },
    ],
    plannedRequiredPerWeek: 4, recovery: [], sauna: [{ date: '2026-01-12', completed: true, durationMinutes: 12 }],
  })
  assert.equal(r.workingSets, 8)
  assert.deepEqual(r.volumeByMuscle.map(v => v.muscle).sort(), ['back', 'calves'])
  assert.equal(r.improved[0].name, 'Row')
  assert.equal(r.recovery.saunaMinutes, 12)
  assert.match(r.focus[0], /main sessions/)
})

test('monthly report: progression % uses the pre-month baseline and flags long plateaus', () => {
  const flat = Array.from({ length: 8 }, (_, i) => perf(`s${i}`, 'bench', addDays('2026-01-05', i * 7), 185, [6, 6, 6, 6]))
  const rising = [perf('r0', 'ohp', '2026-01-26', 95, [8, 8, 8]), perf('r1', 'ohp', '2026-02-02', 95, [10, 9, 9]), perf('r2', 'ohp', '2026-02-16', 100, [9, 8, 8])]
  const all = [...flat, ...rising].sort((a, b) => (a.date < b.date ? -1 : 1))
  const r = monthlyReport({
    start: '2026-02-01', end: '2026-02-28',
    sessions: [], perfsInPeriod: all.filter(p => p.date >= '2026-02-01' && p.date <= '2026-02-28'), historyToEnd: all,
    exercises: [
      { id: 'bench', name: 'Bench', muscleGroup: 'chest', isPriority: true, isBodyweight: false },
      { id: 'ohp', name: 'OHP', muscleGroup: 'shoulders', isPriority: true, isBodyweight: false },
    ],
    plannedRequiredPerWeek: 4, recovery: [], sauna: [],
  })
  const ohp = r.progression.find(p => p.name === 'OHP')!
  assert.equal(ohp.startWeight, 95)
  assert.equal(ohp.endWeight, 100)
  assert.ok(ohp.changePct! > 0)
  assert.ok(r.trends.find(t => t.name === 'Bench')!.status === 'persistent_plateau')
  assert.ok(r.nextBlock.some(s => /Bench/.test(s)))
})
