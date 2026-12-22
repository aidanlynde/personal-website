import type { Course } from '@/game/course';
import { dayNumber } from '@/game/daily';
import { breakdown, type RunSummary } from '@/game/scoring';
import { trickName } from '@/game/sim/run';

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
export const fmtScore = (n: number) => n.toLocaleString('en-US');

/** a Wordle-style summary that spoils nothing about the course */
export function shareText(c: Course, s: RunSummary) {
  const b = breakdown(s, c.par);
  const rings = '🟠'.repeat(s.rings) + '⚪'.repeat(c.rings.length - s.rings);
  const gates = [...s.gates].map(g => (g === '1' ? '🟩' : '🟥')).join('');
  const best = [...s.landings].sort((a, z) => z.spins + z.flips - a.spins - a.flips)[0];
  const tricks = best && best.spins + best.flips ? trickName(best) : 'No tricks';
  const crash = s.crashes ? ` · ${s.crashes} wipeout${s.crashes > 1 ? 's' : ''}` : ' · clean run';
  return [
    `Snow Bunny #${dayNumber(c.key)} 🐰 ${fmtScore(b.total)}`,
    `🪂 ${rings}`,
    `⛷️ ${gates}`,
    `🥕 ${s.carrots + s.airCarrots} · 🤸 ${tricks}${crash}`,
    `🏁 ${fmtTime(s.time)}`,
    'snowbunny.app',
  ].join('\n');
}

export async function share(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }); return 'shared'; }
  } catch { /* cancelled */ }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
