// Pieces the controllers share, ported from the site's game: the kinematic state, ground contact and obstacles.
// Arcade physics that feel right rather than a simulation: a point mass on a heightfield, no physics engine.
import type { Course, Kicker, Surface } from '../course';
import { G, clamp, type Vec3 } from '../math';

export type InputState = {
  /** stick, WASD or the touch pad: x right, y forward, each -1..1 */
  move: [number, number];
  /** held: tuck / dive */
  boost: boolean;
  /** held: brake / flare */
  brake: boolean;
  /** held: jump / pop */
  jump: boolean;
  /** pressed this frame: a trick, and which one is held */
  trick?: 'spin' | 'flip';
  heldTrick?: 'spin' | 'flip';
  throttle?: number; brakeAmt?: number;
};

export const emptyInput = (): InputState => ({ move: [0, 0], boost: false, brake: false, jump: false, throttle: 0, brakeAmt: 0 });

export type Kin = {
  pos: Vec3; vel: Vec3;
  yaw: number; yawRate: number; snow: number;
  grounded: boolean; air: number;
  slide: boolean; stopSide: number;
  steer: number; brake: number; crouch: number; roll: number; pitch: number; phase: number;
  squash: number; hopping: boolean;
  takeoff?: Kicker;
};

export const newKin = (): Kin => ({
  pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, yawRate: 0, snow: 0, grounded: true, air: 0, slide: false, stopSide: 0,
  steer: 0, brake: 0, crouch: 0, roll: 0, pitch: 0, phase: 0, squash: 0, hopping: false,
});

/** Trees as circles in a spatial hash. */
export class Obstacles {
  private cells = new Map<string, { x: number; z: number; r: number }[]>();
  constructor(trees: { x: number; z: number; r: number }[], private size = 8) {
    for (const t of trees) {
      const k = `${Math.floor(t.x / size)},${Math.floor(t.z / size)}`;
      (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(t);
    }
  }
  resolve(x: number, z: number, r: number) {
    const s = this.size, i0 = Math.floor((x - 2) / s), i1 = Math.floor((x + 2) / s), j0 = Math.floor((z - 2) / s), j1 = Math.floor((z + 2) / s);
    let hit = false, nx = 0, nz = 0;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      for (const t of this.cells.get(`${i},${j}`) ?? []) {
        const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz), m = t.r + r;
        if (d < m && d > 1e-4) { x = t.x + dx / d * m; z = t.z + dz / d * m; nx = dx / d; nz = dz / d; hit = true; }
      }
    }
    return { x, z, nx, nz, hit };
  }
}

export type World = { course: Course; obstacles: Obstacles; time: number };
export type Here = { surf: Surface };
export type Ctx = { w: World; inp: InputState; here: Here; hop: boolean };
export type Outcome = void | 'crash' | 'snow' | 'land';

export function grad(c: Course, x: number, z: number): [number, number] {
  const n = c.normalAt(x, z), ny = Math.max(0.08, n[1]);
  return [-n[0] / ny, -n[2] / ny];
}

/** Ballistic vertical motion caught by the surface; returns the impact speed when touching down after airtime. */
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

/** Push out of trees. Returns the speed the body was moving into one, or 0. */
export function collide(k: Kin, w: World, r: number): number {
  const o = w.obstacles.resolve(k.pos[0], k.pos[2], r);
  if (!o.hit) return 0;
  k.pos[0] = o.x; k.pos[2] = o.z;
  const vn = -(k.vel[0] * o.nx + k.vel[2] * o.nz);
  if (vn > 0) { k.vel[0] += vn * o.nx; k.vel[2] += vn * o.nz; }
  return Math.max(0, vn);
}

/** Drag and friction while tumbling after a crash. */
export function tumble(k: Kin, h: number, w: World) {
  const sp = Math.hypot(k.vel[0], k.vel[2]);
  const dv = Math.min(sp, (7 + 0.05 * sp * sp) * h * (k.grounded ? 1 : 0.1));
  if (sp > 1e-3) { k.vel[0] -= (k.vel[0] / sp) * dv; k.vel[2] -= (k.vel[2] / sp) * dv; }
  k.pos[0] += k.vel[0] * h; k.pos[2] += k.vel[2] * h;
  collide(k, w, 0.4);
  const [gx, gz] = grad(w.course, k.pos[0], k.pos[2]);
  vertical(k, h, w.course.groundAt(k.pos[0], k.pos[2]), gx, gz, 0.2);
  k.yaw += k.yawRate * h;
  k.yawRate *= Math.exp(-h * 2);
}

// ------------------------------------------------------------------ kickers (the site's jumps.ts, on the daily course)

/** The painted lip is the launch plane. Crossing it sideways or backwards is safe. */
export function hitsLip(c: Course, pos: Vec3, vel: Vec3, dt: number) {
  for (const lip of c.kickers) {
    const x = pos[0] - lip.x, z = pos[2] - lip.z;
    if (Math.abs(x) > 6 || Math.abs(z) > 6) continue;
    const s = Math.sin(lip.yaw), co = Math.cos(lip.yaw);
    const along = x * s - z * co, speed = vel[0] * s - vel[2] * co;
    if (along <= 0 && speed > 4 && along + speed * dt > 0 && Math.abs(x * co + z * s) <= lip.width) return lip;
  }
}

export function launchSpeed(lip: Kicker, vel: Vec3, pop: boolean) {
  const approach = vel[0] * Math.sin(lip.yaw) - vel[2] * Math.cos(lip.yaw);
  return lip.pop * Math.min(1.04, 0.41 + approach * 0.031) + (pop ? 0.85 : 0);
}

export const speedOf = (k: Kin) => Math.hypot(k.vel[0], k.vel[2]);
export const clampSpeed = (k: Kin, max: number) => { const s = speedOf(k); if (s > max) { k.vel[0] *= max / s; k.vel[2] *= max / s; } };
export { clamp };
