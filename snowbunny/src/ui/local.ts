// What this browser remembers: who you are, your runs today, your streak.
import type { RunSummary } from '@/game/scoring';

export type DayRecord = { attempts: number; best: { score: number; summary: RunSummary } | null; submitted: boolean };
const DAY = (key: string) => 'snowbunny:day:' + key;

const read = <T,>(k: string, fallback: T): T => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : fallback; } catch { return fallback; }
};
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export function player(): { id: string; name: string } {
  let p = read<{ id: string; name: string } | null>('snowbunny:player', null);
  if (!p?.id) {
    const id = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-z0-9-]/gi, '');
    p = { id, name: '' };
    write('snowbunny:player', p);
  }
  return p;
}
export function setName(name: string) { write('snowbunny:player', { ...player(), name }); }

export const dayRecord = (key: string) => read<DayRecord>(DAY(key), { attempts: 0, best: null, submitted: false });
export const saveDay = (key: string, r: DayRecord) => write(DAY(key), r);

/** consecutive days with a finished run, ending today or yesterday */
export function streak(today: string) {
  const days = new Set(read<string[]>('snowbunny:played', []));
  let n = 0;
  const d = new Date(today + 'T12:00:00');
  if (!days.has(today)) d.setDate(d.getDate() - 1);
  for (;;) {
    const k = d.toISOString().slice(0, 10);
    if (!days.has(k)) break;
    n++; d.setDate(d.getDate() - 1);
  }
  return n;
}
export function markPlayed(key: string) {
  const days = read<string[]>('snowbunny:played', []);
  if (!days.includes(key)) write('snowbunny:played', [...days, key].slice(-400));
}
