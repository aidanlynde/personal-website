import type { Vec3, World3 } from '../types';
import { grad, type Kin } from './common';

function clear(w: World3, x: number, z: number) {
  const surface = w.trails?.surfaceAt(x, z, w.season);
  return surface !== 'water' && surface !== 'building' &&
    w.obstacles?.roofAt(x, z) == null && !w.obstacles?.resolve(x, z, .55).hit;
}

// Keep the approach heading unless it points into the mountain. Reject a wall
// or an immediate second cliff even if the contact cell happens to be flat.
export function skiExit(w: World3, x: number, z: number, yaw: number, recovery: boolean) {
  const g = w.ground, y = g.groundAt(x, z);
  const [gx, gz] = grad(g, x, z);
  const slope = Math.hypot(gx, gz);
  if (slope > (recovery ? .85 : 1.12) || !clear(w, x, z)) return null;
  if (recovery && slope > .06) yaw = Math.atan2(-gx, gz);
  const dx = Math.sin(yaw), dz = -Math.cos(yaw);
  const grade = gx*dx + gz*dz;
  if (grade > .22) return null;
  let previous = y;
  for (let d = 4; d <= (recovery ? 64 : 16); d += 4) {
    const u = x + dx*d, v = z + dz*d;
    const height = g.groundAt(u, v);
    const rise = height - previous;
    if (rise > 1.6 || rise < (recovery ? -3.6 : -5) || !clear(w, u, v)) return null;
    if (recovery && d >= 16 && height > y + .5) return null;
    previous = height;
  }
  return { pos: [x, y, z] as Vec3, yaw, grade };
}

// Bounded search only on a failed winter landing. Stay on the same face and
// prefer a nearby runout over teleporting back to the takeoff checkpoint.
export function findRunout(w: World3, k: Kin) {
  const [x, , z] = k.pos;
  const y = w.ground.groundAt(x, z);
  const [gx, gz] = grad(w.ground, x, z);
  const downhill = Math.atan2(-gx, gz);
  let ledge = null;
  for (const radius of [0, 4, 9, 16, 26, 40, 60, 90, 135, 200, 280, 380, 480]) {
    const count = radius ? 20 : 1;
    for (let i = 0; i < count; i++) {
      const angle = downhill + (i % 2 ? -1 : 1) * Math.ceil(i/2) * Math.PI/10;
      const u = x + radius*Math.sin(angle), v = z - radius*Math.cos(angle);
      if (w.ground.groundAt(u, v) > y + 4) continue;
      const exit = skiExit(w, u, v, k.yaw, true);
      if (exit) return exit;
      if (!ledge && w.ground.normalAt(u, v)[1] > .8) {
        const [a,b] = grad(w.ground, u, v);
        ledge = skiExit(w, u, v, Math.atan2(-a,b), false);
      }
    }
  }
  return ledge;
}
