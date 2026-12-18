// On foot: camera-relative walking (Shift runs), a small hop, sliding on slopes too steep to stand on.
import type { Surface } from '../types';
import { forward, rightOf } from '../types';
import { clamp, collide, DEG, ease, G, grad, leanFor, lerp, vertical, wrap, type Ctx, type Kin, type Outcome } from './common';

/** how fast you can walk on each surface (1 = a path) */
const PACE: Partial<Record<Surface, number>> = { scree: 0.72, rock: 0.85, forest: 0.9, glacier: 0.8, offpiste: 0.7, piste: 0.9, water: 0.4 };
export const WALK = 2.6, RUN = 7.2;

export function stepFoot(k: Kin, h: number, c: Ctx): Outcome {
  const { w, inp, here } = c, g = w.ground;
  const [gx, gz] = grad(g, k.pos[0], k.pos[2]);
  const steep = Math.atan(Math.hypot(gx, gz));
  // too steep to stand on: slide (start at 38 deg, regain your feet below 33)
  if (k.grounded) k.slide = k.slide ? steep > 33 * DEG : steep > 38 * DEG;

  // the wish, relative to the camera (W walks away from it, A to its left)
  const cy = w.camYaw ?? k.yaw, f = forward(cy), r = rightOf(cy);
  let wx = f[0] * inp.move[1] + r[0] * inp.move[0], wz = f[2] * inp.move[1] + r[2] * inp.move[0];
  const m = Math.hypot(wx, wz);
  if (m > 1) { wx /= m; wz /= m; }
  const mag = Math.min(1, m);
  const run = inp.boost || (inp.source === 'gamepad' && mag > 0.95);
  const up = mag > 0.01 ? (gx * wx + gz * wz) / mag : 0;
  const vmax = (run ? RUN : WALK) * (PACE[here.surf] ?? 1) * clamp(1 - Math.max(0, up) * 0.9, 0.35, 1);

  if (k.grounded && !k.slide) {
    // responsive, not tank controls: reach the wished velocity in a fraction of a second, stop even quicker
    const a = (mag > 0.05 ? 26 : 36) * h;
    const dx = wx * vmax - k.vel[0], dz = wz * vmax - k.vel[2], d = Math.hypot(dx, dz);
    const s = d > a ? a / d : 1;
    k.vel[0] += dx * s; k.vel[2] += dz * s;
  } else if (k.grounded) {
    // sliding: gravity down the fall line against a little friction; you can only nudge it
    const L2 = 1 + gx * gx + gz * gz;
    k.vel[0] += (-G * gx / L2 + wx * 2) * h;
    k.vel[2] += (-G * gz / L2 + wz * 2) * h;
    const sp = Math.hypot(k.vel[0], k.vel[2]), dv = Math.min(sp, (0.35 * G / Math.sqrt(L2) + 0.03 * sp * sp) * h);
    if (sp > 1e-3) { k.vel[0] -= (k.vel[0] / sp) * dv; k.vel[2] -= (k.vel[2] / sp) * dv; }
  } else {
    const a = 3 * h, dx = wx * vmax - k.vel[0], dz = wz * vmax - k.vel[2], d = Math.hypot(dx, dz);
    if (d > 1e-3 && mag > 0.05) { const s = Math.min(1, a / d); k.vel[0] += dx * s; k.vel[2] += dz * s; }
  }
  // deep water stops you at the shore (when there are no obstacles to do it)
  if (here.waterAhead) {
    const sp = Math.hypot(k.vel[0], k.vel[2]);
    if (sp > 0.05) { const into = (k.vel[0] * Math.sin(k.yaw) - k.vel[2] * Math.cos(k.yaw)); if (into > 0) { k.vel[0] -= Math.sin(k.yaw) * into; k.vel[2] += Math.cos(k.yaw) * into; } }
  }
  if (c.hop && k.grounded && !k.slide) { k.vel[1] = Math.max(0, k.vel[1]) + 4.2; k.hopping = true; k.grounded = false; }

  k.pos[0] += k.vel[0] * h; k.pos[2] += k.vel[2] * h;
  collide(k, w, 0.35);
  const gy = g.groundAt(k.pos[0], k.pos[2]);
  const imp = vertical(k, h, gy, gx, gz, 0.3);
  // walkers keep their feet: a small drop is a step down, not a fall
  if (!k.hopping && !k.grounded && !k.slide && k.air < 0.3 && k.pos[1] - gy < 0.5) {
    k.pos[1] = gy; k.vel[1] = gx * k.vel[0] + gz * k.vel[2]; k.grounded = true; k.air = 0;
  }

  // the body turns to face where it is going
  const sp = Math.hypot(k.vel[0], k.vel[2]);
  const want = sp > 0.25 ? Math.atan2(k.vel[0], -k.vel[2]) : mag > 0.05 ? Math.atan2(wx, -wz) : k.yaw;
  const dyaw = wrap(want - k.yaw) * ease(h, k.slide ? 0.4 : 0.045);
  k.yawRate = dyaw / h;
  k.yaw = wrap(k.yaw + dyaw);

  // pose: a gait cycle per 1.6 m walking, 2.6 m running; lean into turns; lean into a climb, back going down
  k.phase += (sp * h * 2 * Math.PI) / lerp(1.6, 2.6, clamp((sp - WALK) / (RUN - WALK), 0, 1));
  k.squash = Math.max(k.squash * Math.exp(-h * 6), imp > 1.5 ? clamp(imp / 8, 0, 1) : 0);
  k.crouch += ((k.slide ? 0.6 : 0) + k.squash * 0.8 - k.crouch) * ease(h, 0.08);
  k.roll += (leanFor(sp, k.yawRate, 0.3) - k.roll) * ease(h, 0.1);
  const along = gx * Math.sin(k.yaw) - gz * Math.cos(k.yaw);
  k.pitch += ((k.slide ? Math.atan(along) : -0.25 * Math.atan(along)) - k.pitch) * ease(h, 0.15);
  k.steer += (clamp(k.yawRate / 4, -1, 1) - k.steer) * ease(h, 0.1);
  k.brake = 0;
  return imp > 11 ? 'tumble' : undefined;
}
