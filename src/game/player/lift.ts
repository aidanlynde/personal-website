// Riding a lift: sit in the real cabin / chair along the real cable (or rail) from the station you are at to the
// other one, the real ride compressed to 15-25 s, easing out of and into the stations. Space fast-forwards.
import { Path } from '../../journey/osm';
import type { Ground, Lift, Season, Vec3 } from '../types';
import { yawOf } from '../types';
import { clamp } from './common';

/** these only go up */
const UP_ONLY = new Set<Lift['type']>(['chair_lift', 't-bar', 'drag_lift']);
/** pulled along the ground (the skier stands on the snow), or running on rails */
const ON_GROUND = new Set<Lift['type']>(['t-bar', 'drag_lift', 'funicular', 'rack_railway']);
/** how far the seat hangs below the cable */
const HANG: Partial<Record<Lift['type'], number>> = { gondola: 3, mixed_lift: 3, chair_lift: 2.4, cable_car: 5 };

export const canRide = (l: Lift, end: 'bottom' | 'top', season: Season) =>
  l.line.length >= 2 && l.seasons.includes(season) && (end === 'bottom' || !UP_ONLY.has(l.type));

export class LiftRide {
  readonly path: Path;
  readonly T: number;
  t = 0;
  private ground: boolean;

  constructor(readonly lift: Lift, readonly from: 'bottom' | 'top', private g: Ground) {
    this.ground = ON_GROUND.has(lift.type);
    const line = from === 'bottom' ? lift.line : [...lift.line].reverse();
    const hang = HANG[lift.type] ?? 0;
    this.path = new Path(line.map((p) => [p[0], this.ground ? Math.max(p[1], g.groundAt(p[0], p[2])) : p[1] - hang, p[2]] as Vec3));
    const real = lift.seconds > 0 ? lift.seconds : this.path.length / 6;
    this.T = Math.min(real, clamp(10 + real / 50, 15, 25));
    this.squeeze = real / this.T;
  }

  /** how many times faster than the real lift the ride runs (the HUD shows the real speed) */
  readonly squeeze: number;

  /** advance; returns true when the ride is over */
  step(h: number, fast: boolean) { this.t += h * (fast ? 5 : 1); return this.t >= this.T; }

  get u() { return clamp(this.t / this.T, 0, 1); }

  /** distance along the line: accelerate out of the station, cruise, slow into the next */
  private s(u = this.u) {
    const a = Math.min(0.2, 2 / this.T), vm = 1 / (1 - a);
    const f = u < a ? (0.5 * vm * u * u) / a : u > 1 - a ? 1 - (0.5 * vm * (1 - u) * (1 - u)) / a : vm * (u - a / 2);
    return f * this.path.length;
  }

  pos(): Vec3 {
    const p = this.path.at(this.s());
    // drag lifts and trains follow the ground under them (the line is sampled sparsely)
    if (this.ground) p[1] = Math.max(p[1], this.g.groundAt(p[0], p[2]));
    return p;
  }

  /** heading of travel here */
  yaw() {
    const s = this.s(), a = this.path.at(Math.max(0, s - 4)), b = this.path.at(Math.min(this.path.length, s + 4));
    return yawOf([b[0] - a[0], 0, b[2] - a[2]]);
  }

  /** where you step off: past the far station, facing on away from the line */
  arrival(): { pos: Vec3; yaw: number } {
    const st = this.from === 'bottom' ? this.lift.top : this.lift.bottom;
    const L = this.path.length, a = this.path.at(Math.max(0, L - 30)), b = this.path.at(L);
    let dx = b[0] - a[0], dz = b[2] - a[2];
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    const x = st.pos[0] + dx * 10, z = st.pos[2] + dz * 10;
    return { pos: [x, this.g.groundAt(x, z), z], yaw: yawOf([dx, 0, dz]) };
  }
}
