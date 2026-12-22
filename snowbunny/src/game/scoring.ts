// Points. The client adds them up as you ride; the server recomputes the total from the same run summary, capped by
// what today's course actually has, so a submitted score cannot claim more rings or gates than exist.
import type { Course } from './course';

export const POINTS = {
  ring: 150, carrot: 25, airCarrot: 75, gate: 100, gateChainStep: 25, gateChainMax: 4,
  spin: 200, flip: 300, airPerSecond: 40, crash: -100, timePerSecond: 10,
};
export const MAX_MOVES = 4;
export const ATTEMPTS = 3;

/** One kicker landing (the best one per kicker counts): which kicker, the moves landed, the seconds in the air. */
export type Landing = { k: number; spins: number; flips: number; air: number };

export type RunSummary = {
  rings: number; carrots: number; airCarrots: number;
  /** gates in order: '1' clean, '0' missed */
  gates: string;
  landings: Landing[];
  crashes: number;
  /** seconds from launch to the finish line */
  time: number;
};

export const emptySummary = (): RunSummary => ({ rings: 0, carrots: 0, airCarrots: 0, gates: '', landings: [], crashes: 0, time: 0 });

export const gatePoints = (chain: number) => POINTS.gate + POINTS.gateChainStep * Math.min(chain - 1, POINTS.gateChainMax);

export function landingPoints(l: Landing) {
  const moves = Math.min(MAX_MOVES, l.spins + l.flips);
  const base = l.spins * POINTS.spin + l.flips * POINTS.flip;
  return Math.round(base * Math.max(1, moves) + Math.min(3, l.air) * POINTS.airPerSecond);
}

export const timeBonus = (par: number, time: number) => Math.max(0, Math.round((par * 1.25 - time) * POINTS.timePerSecond));

export type Breakdown = { air: number; gates: number; tricks: number; carrots: number; time: number; crashes: number; total: number };

export function breakdown(s: RunSummary, par: number): Breakdown {
  let chain = 0, gates = 0;
  for (const g of s.gates) { if (g === '1') gates += gatePoints(++chain); else chain = 0; }
  const tricks = s.landings.reduce((a, l) => a + landingPoints(l), 0);
  const air = s.rings * POINTS.ring;
  const carrots = s.carrots * POINTS.carrot + s.airCarrots * POINTS.airCarrot;
  const time = timeBonus(par, s.time);
  const crashes = s.crashes * POINTS.crash;
  return { air, gates, tricks, carrots, time, crashes, total: Math.max(0, air + gates + tricks + carrots + time + crashes) };
}

/** Validate a summary against today's course. Returns the reason it is impossible, or null. */
export function invalid(s: RunSummary, c: Course): string | null {
  const int = (x: unknown, max: number) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max;
  if (!s || typeof s !== 'object') return 'summary';
  if (!int(s.rings, c.rings.length)) return 'rings';
  const air = c.carrots.filter(x => x.air).length;
  if (!int(s.airCarrots, air) || !int(s.carrots, c.carrots.length - air)) return 'carrots';
  if (typeof s.gates !== 'string' || s.gates.length > c.gates.length || /[^01]/.test(s.gates)) return 'gates';
  if (!Array.isArray(s.landings) || s.landings.length > c.kickers.length) return 'landings';
  const seen = new Set<number>();
  for (const l of s.landings) {
    if (!l || !int(l.k, c.kickers.length - 1) || seen.has(l.k)) return 'kicker';
    seen.add(l.k);
    if (!l || !int(l.spins, MAX_MOVES) || !int(l.flips, MAX_MOVES) || l.spins + l.flips > MAX_MOVES) return 'moves';
    if (typeof l.air !== 'number' || !(l.air >= 0 && l.air <= 6)) return 'air';
  }
  if (!int(s.crashes, 999)) return 'crashes';
  // faster than ~45 m/s average over the whole course is not skiing
  if (typeof s.time !== 'number' || !(s.time >= (c.length + c.glide) / 45 && s.time < 3600)) return 'time';
  return null;
}
