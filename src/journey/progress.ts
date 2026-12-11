// The single progress value that drives everything. Scroll gives a fraction u (0..1); the camera works in
// "stop space" p (0 Lake, 0.25 Shore, 0.5 Base, 0.75 Ridge, 1 Summit). The mapping gives each leg its share of
// the scroll and lets the camera rest briefly at every stop.

/** Share of the travelling scroll per leg: the walk is short, the valley flight long. */
const LEG = [0.12, 0.38, 0.27, 0.23];
/** Share of the whole scroll the camera rests at each stop. */
const DWELL = 0.04;

const breaks = (() => {
  const travel = 1 - DWELL * 5;
  const b: { u0: number; u1: number; p0: number; p1: number }[] = [];
  let u = 0;
  for (let k = 0; k < 5; k++) {
    b.push({ u0: u, u1: u + DWELL, p0: k / 4, p1: k / 4 });
    u += DWELL;
    if (k < 4) {
      const len = LEG[k] * travel;
      b.push({ u0: u, u1: u + len, p0: k / 4, p1: (k + 1) / 4 });
      u += len;
    }
  }
  return b;
})();

export function scrollToStop(u: number) {
  u = Math.min(1, Math.max(0, u));
  for (const s of breaks) if (u <= s.u1) return s.p0 + ((s.p1 - s.p0) * (u - s.u0)) / Math.max(1e-6, s.u1 - s.u0);
  return 1;
}

/** Scroll fraction at the middle of each stop's rest (for links that jump to a stop). */
export const STOP_SCROLL = breaks.filter((b) => b.p0 === b.p1).map((b) => (b.u0 + b.u1) / 2);

export const STOP_NAMES = ['Lake', 'Shore', 'Base', 'Ridge', 'Summit'] as const;
