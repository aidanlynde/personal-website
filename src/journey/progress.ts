// How the tour moves. The trail has a handful of stops; one scroll gesture flies the camera to the next one. The
// tour's position is a single number in stops (2.5 is halfway from stop 2 to stop 3), a pure function of time while
// a glide is under way, so the WebGL frame loop and the page read the same value whatever their frame rates.

/** Landmarks along the trail in metres: the OpenStreetMap route (osm.json trailMarks; world.ts warns if the
 *  loaded trail disagrees). */
export const MARKS = {
  shore: 236, findeln: 5859, town0: 9216, church: 9783, town1: 10685, furi: 13012, schwarzsee: 16137, hirli: 17585,
  base: 20387, ridge: 21471, end: 22817,
};

/** Height above sea level every 500 m along the trail (JourneyCamera.altitudeAt, so the page can draw the profile
 *  before the terrain loads). The last value is extrapolated: the line crosses 4478 m at the summit. */
const PROFILE = [2539, 2517, 2447, 2380, 2317, 2277, 2294, 2301, 2241, 2159, 2153, 2203, 2152, 2240, 2232, 2065, 1809, 1647,
  1604, 1609, 1606, 1626, 1618, 1655, 1731, 1807, 1869, 1982, 2098, 2263, 2363, 2482, 2573, 2589, 2664, 2761, 2833, 2908,
  2936, 3028, 3169, 3287, 3394, 3676, 3950, 4271, 4598];
export const LOWEST = 1604, HIGHEST = 4478;

export function altitudeAt(s: number) {
  const i = Math.min(PROFILE.length - 2, Math.max(0, Math.floor(s / 500)));
  return PROFILE[i] + (PROFILE[i + 1] - PROFILE[i]) * Math.min(1, Math.max(0, s / 500 - i));
}

/** Metres along the trail at a position in stops. A monotone cubic through the stops, so a long flight passes over the
 *  stops between without a change of pace. */
export function trailAt(stops: readonly { at: number }[], pos: number) {
  const last = stops.length - 1, p = Math.min(last, Math.max(0, pos)), i = Math.min(last - 1, Math.floor(p)), t = p - i;
  const leg = (k: number) => stops[k + 1].at - stops[k].at;
  const slope = (k: number) => (k <= 0 ? leg(0) : k >= last ? leg(last - 1) : (2 * leg(k - 1) * leg(k)) / (leg(k - 1) + leg(k)));
  const a = stops[i].at, d = leg(i), m0 = slope(i), m1 = slope(i + 1);
  return a + m0 * t + (3 * d - 2 * m0 - m1) * t * t + (m0 + m1 - 2 * d) * t * t * t;
}

/** One glide: the critically damped answer (three equal poles) to a new goal. It picks up from whatever position,
 *  speed and acceleration there are, gathers pace, then settles in a long tail without overshooting. */
export type Flight = { to: number; w: number; a: number; b: number; c: number; t0: number };
/** how briskly it answers, per second: the next stop can be read, and left again, about 2.2 s after a gesture.
 *  Lower is slower. DRAG is for following a finger. */
const PACE = 1.8, DRAG = 11;
/** the push that starts a glide from rest, stops per second squared: enough to answer at once, never a jolt */
const PUSH = 2.2;
/** how close counts as at a stop, for the reading and the next gesture */
const NEAR = 0.15;

export type Motion = { pos: number; vel: number; acc: number; done: boolean };

export function launch(from: { pos: number; vel: number; acc: number }, to: number, now: number, w = PACE): Flight {
  const e = from.pos - to;
  const push = Math.min(PUSH, Math.abs(e) * w * w * 0.3);
  const acc = Math.abs(from.vel) < 0.02 && Math.abs(from.acc) < push ? -Math.sign(e) * push : from.acc;
  const b = from.vel + w * e;
  return { to, w, a: e, b, c: (acc - w * w * e + 2 * w * b) / 2, t0: now };
}

export function sample(f: Flight, now: number): Motion {
  const t = Math.max(0, (now - f.t0) / 1000), { w, a, b, c } = f;
  if (w * t > 18) return { pos: f.to, vel: 0, acc: 0, done: true };
  const k = Math.exp(-w * t), p = a + b * t + c * t * t, q = b + 2 * c * t;
  return { pos: f.to + k * p, vel: k * (q - w * p), acc: k * (2 * c - 2 * w * q + w * w * p), done: false };
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Where the tour is. One instance is shared by the page and the canvas. */
export class Tour {
  flight: Flight | null = null;
  /** no long camera moves: every trip is a cut */
  reduced = false;
  /** the stop we are at, or on the way to */
  target = 0;
  /** the stop we are leaving */
  private origin = 0;
  private rest = 0;
  private listeners = new Set<() => void>();
  constructor(readonly last: number) {}

  /** position in stops, with its speed and acceleration, at a time in performance.now() ms */
  at(now: number): Motion {
    const s = this.flight ? sample(this.flight, now) : { pos: this.rest, vel: 0, acc: 0, done: true };
    return { ...s, pos: Math.min(this.last, Math.max(0, s.pos)) };
  }
  /** The stop whose word and text can be seen, how much of them (0..1), and how far past it we are in stops. All of it
   *  follows from the position, so the page and the picture move as one thing. */
  view(now: number) {
    const { pos } = this.at(now), stop = Math.round(pos), off = pos - stop;
    const seen = stop === this.target || stop === this.origin;
    return { stop, off, here: seen ? 1 - smooth(0.05, 0.4, Math.abs(off)) : 0 };
  }
  /** the way we are flying, -1 or 1, until the stop we are bound for can be read; then 0 */
  heading(now: number) {
    const left = this.target - this.at(now).pos;
    return Math.abs(left) > 0.2 ? Math.sign(left) : 0;
  }
  /** still clearly on the way somewhere */
  travelling(now: number) { return Math.abs(this.at(now).pos - this.target) > NEAR; }

  fly(to: number, now = performance.now()) {
    const goal = Math.min(this.last, Math.max(0, to));
    if (this.reduced || (!this.flight && goal === this.rest)) return this.jump(goal);
    this.aim(goal, now);
    this.target = goal;
    this.changed();
  }
  /** Follow a finger: up to a fraction of a stop either side of the one we are at. Let go with fly(). */
  drag(by: number, now = performance.now()) {
    if (this.reduced) return;
    const reach = 0.3 * Math.tanh(by / 0.3);
    this.aim(Math.min(this.last, Math.max(0, this.target + reach)), now, DRAG);
    this.changed();
  }
  private aim(goal: number, now: number, w = PACE) {
    const from = this.at(now), v = this.view(now);
    this.origin = v.here > 0 ? v.stop : -1;
    this.flight = launch(from, goal, now, w);
  }
  jump(to: number) {
    this.flight = null;
    this.rest = this.target = this.origin = Math.min(this.last, Math.max(0, to));
    this.changed();
  }
  /** One stop on from wherever we are headed, with at most one more queued behind it. False at either end. */
  step(dir: number, now = performance.now()) {
    const to = this.target + dir;
    if (to < 0 || to > this.last) return false;
    if (!this.flight || Math.abs(to - this.at(now).pos) <= 2.2) this.fly(to, now);
    return true;
  }
  subscribe(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private changed() { this.listeners.forEach((f) => f()); }
}

/** Turns a stream of wheel events into single steps. A trackpad keeps sending events after the fingers lift, and
 *  those only shrink, so a new gesture is a pause, a change of direction or a clear jump in strength; a wheel that
 *  keeps turning at an even rate keeps walking. */
export class WheelSteps {
  private sum = 0; private lastAt = -1e9; private lastSize = 0; private lastDir = 0;
  private average = 0; private armed = true; private even = 0; private steppedAt = -1e9;

  /** px scrolled at time t (ms); returns the step to take: -1, 0 or 1. `heading`: the way we are flying, or 0 once the
   *  next stop is in view (Tour.heading). A gesture made on the way there is spent, its momentum too, however hard it
   *  was: only one that begins after arriving moves on. Turning back works at any time. */
  feed(px: number, t: number, heading: number) {
    const size = Math.abs(px), dir = Math.sign(px), gap = t - this.lastAt;
    if (!dir) return 0;
    this.lastAt = t;
    this.even = Math.abs(size - this.lastSize) < 1 && size >= 40 ? this.even + 1 : 0;
    const turned = this.lastDir !== 0 && dir !== this.lastDir, paused = gap > 400 || (gap > 160 && size >= this.lastSize);
    const pushed = size > 30 && size > this.average * 2.2 && t - this.steppedAt > 300;
    // a notched wheel that is simply kept turning
    const turning = this.even >= 3 && t - this.steppedAt > 1500;
    if (turned || paused || (!this.armed && (pushed || (turning && !heading)))) {
      this.armed = !heading || dir === -heading;
      this.sum = 0;
      if (turned || paused) this.average = 0;
    }
    this.lastSize = size; this.lastDir = dir;
    this.average = this.average ? this.average * 0.75 + size * 0.25 : size;
    if (!this.armed) return 0;
    this.sum += px;
    if (Math.abs(this.sum) < 40) return 0;
    this.steppedAt = t; this.armed = false; this.sum = 0;
    return dir;
  }
  /** The wheel went to something else on the page: its leftover momentum must not turn into a step. */
  swallow(px: number, t: number) {
    this.lastAt = t; this.lastSize = Math.abs(px); this.lastDir = Math.sign(px); this.armed = false; this.sum = 0;
    this.average = this.lastSize; this.even = 0; this.steppedAt = t;
  }
}
