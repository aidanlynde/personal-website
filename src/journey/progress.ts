// How the tour moves. The trail has a handful of stops; one scroll gesture flies the camera to the next one. The
// tour's position is a single number in stops (2.5 is halfway from stop 2 to stop 3), a pure function of time while
// a flight is under way, so the WebGL frame loop and the page read the same value whatever their frame rates.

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

/** metres along the trail at a position in stops */
export function trailAt(stops: readonly { at: number }[], pos: number) {
  const last = stops.length - 1, p = Math.min(last, Math.max(0, pos)), i = Math.min(last - 1, Math.floor(p));
  return stops[i].at + (stops[i + 1].at - stops[i].at) * (p - i);
}

export type Flight = { from: number; to: number; v: number; t0: number; d: number };

/** Plan a flight at time `now` (ms) from a position and speed (stops per second). A flight from rest leaves at
 *  speed, because easing in from nothing reads as lag; one re-aimed in the air keeps the speed it has. */
export function launch(pos: number, vel: number, to: number, now: number): Flight {
  const D = to - pos, dir = Math.sign(D);
  const v = vel * dir < 0 ? vel : dir * Math.max(0.8, vel * dir);
  return { from: pos, to, v, t0: now, d: Math.min(2.2, 0.75 + 0.35 * Math.abs(D)) };
}

/** A quintic from (from, v) to (to, 0) with no acceleration at either end. */
export function sample(f: Flight, now: number) {
  const u = Math.min(1, Math.max(0, (now - f.t0) / 1000 / f.d));
  if (u >= 1) return { pos: f.to, vel: 0, done: true };
  const D = f.to - f.from, m = f.v * f.d;
  const a = 10 * D - 6 * m, b = -15 * D + 8 * m, c = 6 * D - 3 * m;
  return {
    pos: f.from + m * u + a * u ** 3 + b * u ** 4 + c * u ** 5,
    vel: (m + 3 * a * u ** 2 + 4 * b * u ** 3 + 5 * c * u ** 4) / f.d,
    done: false,
  };
}

/** Where the tour is. One instance is shared by the page and the canvas. */
export class Tour {
  flight: Flight | null = null;
  /** no long camera moves: every trip is a cut */
  reduced = false;
  private rest = 0;
  private listeners = new Set<() => void>();
  constructor(readonly last: number) {}

  /** position and speed (stops per second) at a time in performance.now() ms */
  at(now: number) {
    const s = this.flight ? sample(this.flight, now) : { pos: this.rest, vel: 0, done: true };
    return { pos: Math.min(this.last, Math.max(0, s.pos)), vel: s.vel, done: s.done };
  }
  /** the stop we are at, or on the way to */
  get target() { return this.flight ? this.flight.to : this.rest; }

  fly(to: number, now = performance.now()) {
    const { pos, vel } = this.at(now), goal = Math.min(this.last, Math.max(0, to));
    if (this.reduced || Math.abs(goal - pos) < 1e-4) return this.jump(goal);
    this.flight = launch(pos, vel, goal, now);
    this.changed();
  }
  jump(to: number) {
    this.flight = null;
    this.rest = Math.min(this.last, Math.max(0, to));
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

  /** px scrolled at time t (ms); returns the step to take: -1, 0 or 1 */
  feed(px: number, t: number, flying: boolean) {
    const size = Math.abs(px), dir = Math.sign(px), gap = t - this.lastAt;
    if (!dir) return 0;
    this.lastAt = t;
    this.even = Math.abs(size - this.lastSize) < 1 && size >= 40 ? this.even + 1 : 0;
    const turned = this.lastDir !== 0 && dir !== this.lastDir;
    if (turned || gap > 400 || (gap > 160 && size >= this.lastSize)) { this.armed = true; this.sum = 0; this.average = 0; }
    else if (!this.armed && size > 24 && size > this.average * 1.9 && t - this.steppedAt > 300) { this.armed = true; this.sum = 0; }
    else if (!this.armed && !flying && this.even >= 3 && t - this.steppedAt > 500) { this.armed = true; this.sum = 0; }
    this.lastSize = size; this.lastDir = dir;
    this.average = this.average ? this.average * 0.75 + size * 0.25 : size;
    if (!this.armed) return 0;
    this.sum += px;
    if (Math.abs(this.sum) < 24) return 0;
    this.steppedAt = t; this.armed = false; this.sum = 0;
    return dir;
  }
  /** The wheel went to something else on the page: its leftover momentum must not turn into a step. */
  swallow(px: number, t: number) {
    this.lastAt = t; this.lastSize = Math.abs(px); this.lastDir = Math.sign(px); this.armed = false; this.sum = 0;
    this.average = this.lastSize; this.even = 0; this.steppedAt = t;
  }
}
