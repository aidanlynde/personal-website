// The single progress value that drives everything. The page alternates travel and reading: each chapter (see
// chapters.ts) is a `gap` of empty scroll where the camera flies, then a panel that pins for `read` of scroll
// while the camera all but holds. Arrival and departure points become knots, and a monotone cubic through them
// maps scroll to camera progress: the camera eases out of every stop and into the next, with no stop-start
// pulsing and no jump in speed. All scroll units are viewport-height percent.
import type { JourneyCamera } from './camera';

export type Anchor = 'lake' | 'shore' | 'town' | 'townOut' | 'base' | 'ridge' | 'summit';

/** A camera position: an anchor on the trail plus metres along it (negative = before it), or a fraction of the
 *  way between two anchors. */
export type CamAt = { at: Anchor; m?: number } | { between: [Anchor, Anchor]; f: number };

export type ChapterSpec = {
  id: string;
  /** empty scroll before the panel arrives, while the camera travels */
  gap: number;
  /** scroll the panel stays pinned for */
  read: number;
  /** where the camera is when the panel pins */
  cam: CamAt;
  /** where it is when the panel releases: `end`, or `drift` metres on from `cam` (default: a slow 15 m) */
  end?: CamAt;
  drift?: number;
};

export type Timeline = {
  /** scroll offset in viewport-height percent (scrollY / innerHeight * 100) -> camera progress p */
  p(x: number): number;
  /** total scroll length in the same units (document height minus one viewport) */
  max: number;
  /** each chapter's start offset in the document, in the same units */
  starts: number[];
};

function anchorS(jc: JourneyCamera, a: Anchor) {
  const f = jc.stopF, L = jc.LEN;
  switch (a) {
    case 'lake': return 0;
    case 'shore': return f[1] * L;
    case 'town': return jc.sTown0;
    case 'townOut': return jc.sTown1;
    case 'base': return f[2] * L;
    case 'ridge': return f[3] * L;
    case 'summit': return L;
  }
}

function camP(jc: JourneyCamera, c: CamAt) {
  if ('between' in c) {
    const a = anchorS(jc, c.between[0]), b = anchorS(jc, c.between[1]);
    return jc.pAt(a + (b - a) * c.f);
  }
  if (c.at === 'summit' && !c.m) return 1;
  if (c.at === 'lake' && !c.m) return 0;
  return jc.pAt(Math.min(jc.LEN, Math.max(0, anchorS(jc, c.at) + (c.m ?? 0))));
}

/** Fritsch-Carlson monotone cubic Hermite through (xs, ys). */
function monotone(xs: number[], ys: number[]) {
  const n = xs.length;
  if (n < 2) return () => ys[0] ?? 0;
  const d: number[] = [], m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-9, xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Chapter layout in scroll units, independent of the camera (the overlay needs it before the world loads).
 *  A chapter's section is its gap (a spacer) followed by read + 100 (the pinned panel); starts are where each
 *  panel pins. */
export function layout(chapters: ChapterSpec[]) {
  const starts: number[] = [];
  let acc = 0;
  for (const c of chapters) { acc += c.gap; starts.push(acc); acc += c.read + 100; }
  return { starts, max: acc - 100 };
}

export function buildTimeline(chapters: ChapterSpec[], jc: JourneyCamera): Timeline {
  const { starts, max } = layout(chapters);
  const xs: number[] = [], ys: number[] = [];
  const knot = (x: number, p: number) => {
    x = Math.min(max, x);
    if (xs.length && x <= xs[xs.length - 1]) { ys[ys.length - 1] = Math.max(ys[ys.length - 1], p); return; }
    xs.push(x); ys.push(p);
  };
  if (starts[0] > 0) knot(0, 0);
  chapters.forEach((c, i) => {
    const a = camP(jc, c.cam);
    const b = c.end ? camP(jc, c.end) : jc.pAt(Math.min(jc.LEN, jc.arcAt(a) + (c.drift ?? 15)));
    knot(starts[i], a);
    knot(starts[i] + c.read, b);
  });
  // never run backwards, even if two anchors are listed out of order
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1]);
  return { p: monotone(xs, ys), max, starts };
}
