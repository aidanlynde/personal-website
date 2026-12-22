'use client';
import type { Row } from '@/lib/store';
import { fmtScore, fmtTime } from './share';

export function Board({ top, you, total, loading, error }: { top: Row[]; you: Row | null; total: number; loading?: boolean; error?: string }) {
  if (error) return <p className="muted">{error}</p>;
  if (loading) return <p className="muted">Loading the board…</p>;
  if (!top.length) return <p className="muted">No runs yet today. Be the first bunny down!</p>;
  const shown = top.slice(0, 10);
  const youShown = shown.some(r => r.you);
  return (
    <div className="board">
      <ol>
        {shown.map((r, i) => <Line key={i} r={r} />)}
        {you && !youShown && <><li className="gap">…</li><Line r={you} /></>}
      </ol>
      <p className="muted small">{total} bunn{total === 1 ? 'y' : 'ies'} today</p>
    </div>
  );
}

function Line({ r }: { r: Row }) {
  return (
    <li className={r.you ? 'you' : ''}>
      <span className="rank">{r.rank}</span>
      <span className="name">{r.name}{r.you ? ' (you)' : ''}</span>
      <span className="pts">{fmtScore(r.score)}</span>
      <span className="t">{fmtTime(r.time)}</span>
    </li>
  );
}
