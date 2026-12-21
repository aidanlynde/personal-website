// The single progress value that drives everything: scroll -> distance along the trail.
// The walk never stops. Between chapters the camera moves at a cruising pace set by the ground it covers (slow
// at the lake where the eye is at walking height, the pace of the Zermatt flythrough elsewhere, a little quicker
// on the long open stretches where it is higher up); while a chapter's panel is up it keeps walking at reading
// pace. Every change of speed is smoothed over most of a screen of scroll, so there is no stop-start pulsing.
// The gap of scroll between chapters is derived from the distance between them, so the pace stays even when a
// chapter moves. All scroll units are viewport-height percent (vh).
import type { JourneyCamera } from './camera';

/** Landmarks along the trail in metres: the OpenStreetMap route (osm.json trailMarks; world.ts warns if the
 *  loaded trail disagrees). Chapters are placed relative to these. */
export const MARKS = {
  shore: 236, findeln: 5859, town0: 9216, church: 9783, town1: 10685, furi: 13012, schwarzsee: 16137, hirli: 17585,
  base: 20387, ridge: 21471, end: 22817,
};

/** Cruising pace in metres of trail per vh of scroll, by distance along the trail (linear between points). */
const CRUISE: [number, number][] = [
  [0, 0.55], // at the lake, eye at walking height: a stroll
  [MARKS.shore, 0.8],
  [1000, 1.8], // lifting off over the outlet
  [2200, 3.4], // the 5-Seenweg past Grindjisee and Grünsee: the village's pace
  // Budget more scroll for the steep drop below Findeln, before the
  // camera reaches the rooftops. The long traverse above can run faster.
  [4400, 3.5],
  [MARKS.findeln, 3.1],
  [MARKS.town0 - 1900, 2.35],
  [MARKS.town0 - 900, 2.25], // looking out over the village on the way down
  [MARKS.town0, 3.1], // the village: the reference pace
  [MARKS.town1, 3.3],
  [MARKS.town1 + 800, 4.4], // up the valley to Furi and under the lifts to Schwarzsee
  [MARKS.schwarzsee - 400, 4.2],
  [MARKS.schwarzsee + 300, 3.4], // the lake and its chapel
  [MARKS.hirli, 3.8], // the switchbacks up the Hörnli ridge
  [MARKS.base - 900, 3.4],
  [MARKS.base, 2.6], // the hut
  [MARKS.ridge, 2.4], // up the ridge, close to the rock
  [MARKS.end - 750, 1.65],
  [MARKS.end, 1.4],
];

export function cruiseAt(s: number) {
  if (s <= CRUISE[0][0]) return CRUISE[0][1];
  for (let i = 1; i < CRUISE.length; i++) {
    const [s1, v1] = CRUISE[i];
    if (s <= s1) { const [s0, v0] = CRUISE[i - 1]; return v0 + ((v1 - v0) * (s - s0)) / Math.max(1e-6, s1 - s0); }
  }
  return CRUISE[CRUISE.length - 1][1];
}

/** vh of scroll to walk from s0 to s1 at cruising pace */
function travelVh(s0: number, s1: number) {
  let t = 0;
  const step = 5;
  for (let s = s0; s < s1; s += step) t += Math.min(step, s1 - s) / cruiseAt(s + step / 2);
  return t;
}

export type ChapterSpec = {
  id: string;
  /** metres along the trail where the panel pins */
  at: number;
  /** scroll the panel stays pinned for (vh) */
  read: number;
  /** metres walked while it is pinned (reading pace; 0 holds the view) */
  walk: number;
};

export type Timeline = {
  /** scroll offset in viewport-height percent (scrollY / innerHeight * 100) -> camera progress p */
  p(x: number): number;
  /** distance along the trail at a scroll offset */
  s(x: number): number;
  /** total scroll length in the same units (document height minus one viewport) */
  max: number;
  /** each chapter's start offset in the document, in the same units */
  starts: number[];
};

/** Chapter layout in scroll units, independent of the camera (the overlay needs it before the world loads).
 *  A chapter's section is its gap (a spacer) followed by read + 100 (the pinned panel and its exit); starts are
 *  where each panel pins. Gaps come from the distance to walk at cruising pace. */
export function layout(chapters: ChapterSpec[]) {
  const starts: number[] = [], gaps: number[] = [];
  let acc = 0, prevEnd = 0;
  chapters.forEach((c, i) => {
    // the walk from the previous panel's release to this one's pin spans its 100 vh exit plus this gap
    // The exit already supplies one screen of movement. Compress long flights
    // while keeping the speed variation within each stretch of the route.
    const travel = travelVh(prevEnd, c.at);
    // The 6 km descent used to hit the same ceiling as a short transfer.
    const gap = i === 0 ? 0 : Math.min(345, Math.round((c.id === 'about' ? .21 : .15) * travel));
    gaps.push(gap);
    acc += gap; starts.push(acc); acc += c.read + 100;
    prevEnd = c.at + c.walk;
  });
  return { starts, gaps, max: acc - 100 };
}

export function buildTimeline(chapters: ChapterSpec[], jc: Pick<JourneyCamera, 'LEN' | 'pAt'>, reduced = false): Timeline {
  const { starts, max } = layout(chapters);
  if (reduced) {
    // Switch compositions between panels without a long camera flight.
    const s = (x: number) => {
      let i = 0;
      while (i + 1 < starts.length && x >= starts[i + 1] - 60) i++;
      return Math.min(jc.LEN, chapters[i].at);
    };
    return { s, p: x => jc.pAt(s(x)), max, starts };
  }
  const N = Math.ceil(max) + 1;
  const S = new Float64Array(N);
  const LEN = jc.LEN;
  // 1. the raw walk, a value per vh: reading pace inside each panel, cruising pace (shaped by cruiseAt) between
  const fill = (x0: number, x1: number, s0: number, s1: number, cruise: boolean) => {
    const a = Math.max(0, Math.round(x0)), b = Math.min(N - 1, Math.round(x1));
    if (b <= a) return;
    if (!cruise || s1 <= s0) { for (let x = a; x <= b; x++) S[x] = s0 + ((s1 - s0) * (x - a)) / (b - a); return; }
    // time-at-cruise from s0 to each point, normalised, then inverted onto the grid
    const ss: number[] = [s0], ts: number[] = [0];
    for (let s = s0; s < s1;) { const ds = Math.min(4, s1 - s); ts.push(ts[ts.length - 1] + ds / cruiseAt(s + ds / 2)); s += ds; ss.push(s); }
    const T = ts[ts.length - 1];
    let j = 0;
    for (let x = a; x <= b; x++) {
      const t = (T * (x - a)) / (b - a);
      while (j < ts.length - 2 && ts[j + 1] < t) j++;
      const f = (t - ts[j]) / Math.max(1e-9, ts[j + 1] - ts[j]);
      S[x] = ss[j] + (ss[j + 1] - ss[j]) * Math.min(1, Math.max(0, f));
    }
  };
  let px = 0, ps = 0;
  chapters.forEach((c, i) => {
    const at = Math.min(LEN, c.at), end = Math.min(LEN, c.at + c.walk);
    if (i > 0) fill(px, starts[i], ps, at, true);
    fill(starts[i], starts[i] + c.read, at, end, false);
    px = starts[i] + c.read; ps = end;
  });
  if (px < N - 1) fill(px, N - 1, ps, ps, false);

  // 2. smooth the speed (three box passes ~ a gaussian over most of a screen of scroll), then integrate again,
  //    rescaled so the walk still ends where it should
  let v = new Float64Array(N);
  for (let x = 1; x < N; x++) v[x] = S[x] - S[x - 1];
  const R = 21;
  for (let pass = 0; pass < 3; pass++) {
    const o = new Float64Array(N);
    const src = v;
    const at = (k: number) => src[Math.min(N - 1, Math.max(1, k))];
    let acc = 0;
    for (let k = -R; k <= R; k++) acc += at(1 + k);
    for (let x = 1; x < N; x++) { o[x] = acc / (2 * R + 1); acc += at(x + R + 1) - at(x - R); }
    v = o;
  }
  const total = S[N - 1] - S[0];
  let sum = 0;
  for (let x = 1; x < N; x++) sum += v[x];
  const k = sum > 0 ? total / sum : 1;
  const out = new Float64Array(N);
  out[0] = S[0];
  for (let x = 1; x < N; x++) out[x] = Math.min(LEN, out[x - 1] + v[x] * k);

  const sAt = (x: number) => {
    if (x <= 0) return out[0];
    if (x >= N - 1) return out[N - 1];
    const i = Math.floor(x), f = x - i;
    return out[i] + (out[i + 1] - out[i]) * f;
  };
  return { s: sAt, p: (x: number) => jc.pAt(sAt(x)), max, starts };
}

/** Closed-form critically damped tracking in metres. A wheel flick, a dropped
 * frame and a direction reversal all keep the current velocity. */
export function followFlight(state: { sCam: number; vel: number }, target: number, dt: number, length: number) {
  const offset = state.sCam - target;
  const omega = 5.8;
  const decay = Math.exp(-omega * dt);
  const j = state.vel + omega * offset;
  state.sCam = target + (offset + j * dt) * decay;
  state.vel = (state.vel - j * omega * dt) * decay;
  if (state.sCam < 0 || state.sCam > length) {
    state.sCam = Math.max(0, Math.min(length, state.sCam));
    state.vel = 0;
  } else if (Math.abs(state.sCam - target) < .01 && Math.abs(state.vel) < .01) {
    state.sCam = target;
    state.vel = 0;
  }
}
