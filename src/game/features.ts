import { LINES } from './jumps';

export const HALF_RAIL = 9;
export const RAILS = [
  { x: 2355.09, z: -7279, yaw: 3.118, log: false },
  { x: 2286, z: -7001, yaw: -2.617, log: true },
  { x: 1931, z: -6387, yaw: 3.001, log: true },
  { x: 1906, z: -6293, yaw: 3.001, log: true },
  ...LINES.map(l => ({ ...l.point(85, 18), yaw: l.yaw, log: false })),
];

export function offset(p: { x: number; z: number; yaw: number }, d: number, r = 0) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  return { x: p.x + d*s + r*c, z: p.z - d*c + r*s };
}

// Stagger the stands around a clear central run-in and two outside lines.
export const GLADE = RAILS.filter(r => r.log).flatMap(r =>
  Array.from({ length: 28 }, (_, i) => {
    const t = i * 2.4 + r.x;
    const d = (i%14 - 6.5)*5 + Math.sin(t)*2;
    const side = (i < 14 ? 1 : -1)*(8 + 2*Math.cos(t) + 2*Math.sin(d*.13));
    return { ...offset(r, d, side), height: 7 + 3*Math.sin(t*.8) };
  }))
  // Keep the inside of the bend above Furi clear for fast through traffic.
  .filter(t => t.z > -6345 || t.x > 1932);
