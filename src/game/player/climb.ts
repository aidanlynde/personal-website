// Climbing the Hörnli ridge: a rail along the real route (the 'climb' trail), roped to a partner 6 m below.
// W up, S down, Shift faster. Speeds are game-time: the hands move at 1.2 m/s (3 m/s with Shift) while progress
// along the ~2.5 km route is compressed, so the climb takes a couple of minutes rather than six hours.
import { Path } from '../../journey/osm';
import type { Ground, InputState, Trail, Vec3 } from '../types';
import { yawOf } from '../types';
import { clamp, lerp } from './common';

export const CLIMB = 1.2, CLIMB_FAST = 3;
/** seconds for the whole route at the normal pace */
const ROUTE_SECONDS = 180;

export class ClimbRail {
  readonly path: Path;
  /** progress metres per hand metre */
  readonly C: number;
  s = 0;
  /** hand-over-hand cycle, radians */
  reach = 0;

  constructor(trail: Trail, g: Ground) {
    let pts = trail.line;
    if (pts[0][1] > pts[pts.length - 1][1]) pts = [...pts].reverse();
    // densify to ~3 m and lay it on today's ground (the baked heights may be from a coarser tile)
    const out: Vec3[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 3));
      for (let j = 0; j < n; j++) {
        const x = lerp(a[0], b[0], j / n), z = lerp(a[2], b[2], j / n);
        out.push([x, g.groundAt(x, z), z]);
      }
    }
    const e = pts[pts.length - 1];
    out.push([e[0], g.groundAt(e[0], e[2]), e[2]]);
    this.path = new Path(out);
    this.C = Math.max(1, this.path.length / (CLIMB * ROUTE_SECONDS));
  }

  get length() { return this.path.length; }
  get atTop() { return this.s >= this.path.length - 0.01; }

  /** W up, S down; returns 'bottom' when you climb down past the start */
  step(h: number, inp: InputState): 'bottom' | void {
    const m = clamp(inp.move[1], -1, 1), dir = Math.abs(m) > 0.2 ? m : 0;
    const v = dir * (inp.boost ? CLIMB_FAST : CLIMB);
    const before = this.s;
    this.reach += Math.abs(v) * h * 2 * Math.PI / 0.9;
    this.s = clamp(this.s + v * this.C * h, 0, this.path.length);
    if (dir < 0 && before <= 0) return 'bottom';
  }

  pos(): Vec3 { return this.path.at(this.s); }
  /** heading up the route here */
  yaw() {
    const a = this.path.at(Math.max(0, this.s - 3)), b = this.path.at(Math.min(this.path.length, this.s + 3));
    return yawOf([b[0] - a[0], 0, b[2] - a[2]]);
  }
  /** steepness of the route here (+ up), radians */
  pitch() {
    const a = this.path.at(Math.max(0, this.s - 3)), b = this.path.at(Math.min(this.path.length, this.s + 3));
    return Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2]) + 1e-3);
  }
  /** the second, 6 m of rope below */
  partner(): Vec3 { return this.path.at(Math.max(0, this.s - 6)); }
}
