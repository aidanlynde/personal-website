// Pieces every controller shares: the fixed step, the kinematic state, ground contact, surfaces and safe points.
// Arcade physics that feel right rather than a simulation: point masses on a heightfield, no physics engine.
import type { Ground, InputState, Surface, TrailHit, Vec3, World3 } from '../types';

export const G = 9.81;
/** fixed physics step (120 Hz): stable on 4 m terrain cells at 20 m/s, independent of the display rate */
export const STEP = 1 / 120;
/** the summer snow line, world y (about 3050 m a.s.l.): no bikes above it */
export const SNOW_Y = 512;
export const DEG = Math.PI / 180;

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** first-order lag factor for one step of h seconds with time constant tau */
export const ease = (h: number, tau: number) => 1 - Math.exp(-h / Math.max(1e-4, tau));
/** move x toward t by at most r */
export const approach = (x: number, t: number, r: number) => (x < t ? Math.min(t, x + r) : Math.max(t, x - r));
export const finite = (v: Vec3) => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);

/** Height gradient (rise per metre along x and z) from the surface normal. */
export function grad(g: Ground, x: number, z: number): [number, number] {
  const n = g.normalAt(x, z), ny = Math.max(0.08, n[1]);
  return [-n[0] / ny, -n[2] / ny];
}

/** The kinematic state the controllers integrate (one per player; each activity uses what it needs). */
export type Kin = {
  /** contact point (feet, wheels, ski base, harness) and world velocity */
  pos: Vec3; vel: Vec3;
  /** heading of the body / bike / skis / wing, and how fast it turned last step */
  yaw: number; yawRate: number; snow: number;
  /** touching the ground, or within the suspension's reach of it */
  grounded: boolean;
  /** seconds since the last ground contact */
  air: number;
  /** foot: sliding on a slope too steep to stand on; skis: which way a hockey stop swings */
  slide: boolean; stopSide: number;
  /** smoothed controls and pose terms */
  steer: number; brake: number; crouch: number; roll: number; pitch: number; phase: number;
  /** landing compression, 0..1, decays */
  squash: number;
  /** a hop is under way (foot: no ground glue until it lands) */
  hopping: boolean;
  grind?: (typeof import('../features').RAILS)[number];
  takeoff?: import('../jumps').Lip;
};

export const newKin = (): Kin => ({
  pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, yawRate: 0, snow: 0, grounded: true, air: 0, slide: false, stopSide: 0,
  steer: 0, brake: 0, crouch: 0, roll: 0, pitch: 0, phase: 0, squash: 0, hopping: false,
});

/** Facts about where the player is, looked up once per frame rather than every step. */
export type Here = {
  surf: Surface;
  /** nearest trail of the kind this activity likes (bike trails, pistes), or null */
  trail: TrailHit | null;
  /** deep water just ahead (when there are no obstacles to stop you) */
  waterAhead: boolean;
};

export type Ctx = { w: World3; inp: InputState; here: Here; /** jump pressed (first step of the frame only) */ hop: boolean };

/** What a step asks the Player to do next. */
export type Outcome = void | 'crash' | 'tumble' | 'snow' | 'land' | 'dismount';

/**
 * Vertical motion over the ground: ballistic, caught by the surface. In contact the vertical speed follows the
 * surface under the horizontal velocity, so the body only leaves it where the ground falls away faster than gravity
 * (lips, crests, cliffs). Within `tol` of the ground it still counts as grounded (suspension, legs), so the 4 m
 * terrain cells do not flicker you into the air. Returns the impact speed into the surface when touching down after
 * real airtime, else 0.
 */
export function vertical(k: Kin, h: number, gy: number, gx: number, gz: number, tol: number): number {
  k.vel[1] -= G * h;
  k.pos[1] += k.vel[1] * h;
  const vyT = gx * k.vel[0] + gz * k.vel[2];
  if (k.pos[1] <= gy) {
    const ny = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    const impact = Math.max(0, (vyT - k.vel[1]) * ny);
    const flew = k.air > 0.15;
    k.pos[1] = gy;
    k.vel[1] = Math.max(k.vel[1], vyT);
    k.grounded = true; k.air = 0; k.hopping = false; k.takeoff = undefined;
    return flew ? impact : 0;
  }
  k.air += h;
  k.grounded = k.pos[1] - gy < tol && !k.hopping;
  return 0;
}

/** Push out of obstacles (buildings, trunks, deep water). Returns the speed the body was moving into it, or 0. */
export function collide(k: Kin, w: World3, r: number): number {
  if (!w.obstacles) return 0;
  const clearance = k.grounded ? 0 : k.pos[1] - w.ground.groundAt(k.pos[0], k.pos[2]);
  const o = w.obstacles.resolve(k.pos[0], k.pos[2], r, clearance);
  if (!o.hit) return 0;
  k.pos[0] = o.x; k.pos[2] = o.z;
  const vn = -(k.vel[0] * o.nx + k.vel[2] * o.nz);
  if (vn > 0) { k.vel[0] += vn * o.nx; k.vel[2] += vn * o.nz; }
  return Math.max(0, vn);
}

/** Air drag and ground friction on the horizontal velocity while tumbling. */
export function tumble(k: Kin, h: number, w: World3) {
  const sp = Math.hypot(k.vel[0], k.vel[2]);
  const dv = Math.min(sp, (7 + 0.05 * sp * sp) * h * (k.grounded ? 1 : 0.1));
  if (sp > 1e-3) { k.vel[0] -= (k.vel[0] / sp) * dv; k.vel[2] -= (k.vel[2] / sp) * dv; }
  k.pos[0] += k.vel[0] * h; k.pos[2] += k.vel[2] * h;
  collide(k, w, 0.4);
  const [gx, gz] = grad(w.ground, k.pos[0], k.pos[2]);
  vertical(k, h, w.ground.groundAt(k.pos[0], k.pos[2]), gx, gz, 0.2);
  k.yaw += k.yawRate * h;
  k.yawRate *= Math.exp(-h * 2);
}

/** Lean into a turn: tan(phi) = v * omega / g. */
export const leanFor = (v: number, omega: number, max: number) => clamp(Math.atan((v * omega) / G), -max, max);

/** Grounded, on-trail places the player has been, about one a second, to respawn at after a crash. */
export class SafeRing {
  private ring: { pos: Vec3; yaw: number; t: number }[] = [];
  private last = -Infinity;
  push(pos: Vec3, yaw: number, t: number, force = false) {
    if (!force && t - this.last < 1) return;
    this.last = t;
    this.ring.push({ pos: [...pos] as Vec3, yaw, t });
    if (this.ring.length > 12) this.ring.shift();
  }
  /** the newest point at least `age` seconds old (so not the moment before the crash), else the oldest */
  pick(t: number, age = 2.5) {
    for (let i = this.ring.length - 1; i >= 0; i--) if (t - this.ring[i].t >= age) return this.ring[i];
    return this.ring[0] ?? null;
  }
  clear() { this.ring = []; this.last = -Infinity; }
}
