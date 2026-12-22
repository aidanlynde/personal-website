// Mountain bike (summer): gravity along the slope, pedalling that fades with speed, rolling resistance by surface,
// drag, brakes, grip-limited steering that drifts when you ask for more than the tyres have, airtime off lips,
// crashes on hard landings and head-on hits. The rider owns the line even when crossing a mapped trail.
import { hitsLip, launchSpeed, rampHeight } from '../jumps';
import type { Surface } from '../types';
import { forward, rightOf, yawOf } from '../types';
import { approach, clamp, collide, DEG, ease, G, grad, leanFor, vertical, wrap, type Ctx, type Kin, type Outcome } from './common';

/** rolling resistance, tyre grip (mu) and how rough it rides, by surface */
const RIDE: Partial<Record<Surface, [number, number, number]>> = {
  bikeTrail: [0.02, 0.85, 0.12], path: [0.02, 0.8, 0.18], road: [0.015, 0.9, 0], meadow: [0.06, 0.6, 0.45],
  forest: [0.1, 0.55, 0.6], scree: [0.1, 0.45, 0.9], rock: [0.05, 0.7, 0.75], glacier: [0.06, 0.2, 0.25],
  piste: [0.06, 0.6, 0.45], offpiste: [0.06, 0.6, 0.45],
};
export const bikeSurface = (s: Surface) => RIDE[s] ?? [0.06, 0.6, 0.45];

/** drag k (1/m): terminal speed sqrt(g sin(slope) / k), about 65 km/h on a 15 deg trail */
const DRAG = 0.0065, DRAG_TUCK = 0.0045;
const OMEGA_MAX = 2.4;

export function stepBike(k: Kin, h: number, c: Ctx): Outcome {
  const { w, inp, here } = c, g = w.ground;
  const [crr, mu] = bikeSurface(here.surf);
  const [gx, gz] = grad(g, k.pos[0], k.pos[2]);
  const L2 = 1 + gx * gx + gz * gz, cn = 1 / Math.sqrt(L2);
  const brake = clamp(inp.brakeAmt ?? (inp.brake ? 1 : 0), 0, 1);
  // W + S (or both triggers) should scrub speed even before throttle release.
  const pedal = clamp(Math.max(inp.move[1], inp.throttle ?? 0), 0, 1) * (1 - brake);
  k.steer = approach(k.steer, inp.move[0], h * (k.steer * inp.move[0] < 0 ? 24 : 16));
  k.brake = approach(k.brake, brake, h * 14);
  const f = forward(k.yaw), r = rightOf(k.yaw);
  let vf = k.vel[0] * f[0] + k.vel[2] * f[2], vr = k.vel[0] * r[0] + k.vel[2] * r[2];

  if (k.grounded) {
    // along the bike: gravity and pedalling, then the losses, which can only slow you (never push you back)
    const sprint = inp.boost && pedal > 0;
    const push = pedal * (sprint ? 9.2 : 6.6) * clamp(1 - Math.max(0, vf) / (sprint ? 30 : 22), 0, 1);
    vf += (-G * (gx * f[0] + gz * f[2]) / L2 + push) * h;
    const kd = inp.boost ? DRAG_TUCK : DRAG;
    const loss = (crr * G * cn + kd * vf * vf + k.brake * 1.48 * mu * G * cn) * h;
    vf = Math.abs(vf) <= loss ? 0 : vf - Math.sign(vf) * loss;
    // across: side-slope gravity against the tyres' grip; more than the grip and you drift
    vr += (-G * (gx * r[0] + gz * r[2]) / L2) * h;
    const grip = mu * (k.brake > 0.5 ? 0.75 : 1) * G * cn * h;
    vr = Math.abs(vr) <= grip ? 0 : vr - Math.sign(vr) * grip;
    // steering: yaw rate up to what the grip holds at this speed (a little past it with the rear brake on: skids)
    const v = Math.abs(vf);
    const cap = Math.min(OMEGA_MAX, (mu * G * (1.28 + 0.79 * clamp((v - 4) / 6, 0, 1) + k.brake * 0.18)) / Math.max(v, 0.5));
    const omega = k.steer * cap * (vf < -0.2 ? -1 : 1) * clamp(0.3 + v, 0, 1);
    k.yaw = wrap(k.yaw + omega * h);
    k.yawRate = omega;
    k.vel[0] = vf * f[0] + vr * r[0];
    k.vel[2] = vf * f[2] + vr * r[2];
    k.phase = pedal > 0 ? k.phase + (Math.max(0, vf) * h * 2 * Math.PI) / 5.5 : k.phase + (Math.round(k.phase / Math.PI) * Math.PI - k.phase) * ease(h, 0.3);
  } else {
    // in the air: no traction; turn the bars a little for style (land straight or crash)
    const sp = Math.hypot(k.vel[0], k.vel[2]), dv = DRAG * sp * sp * h;
    if (sp > 1e-3) { k.vel[0] -= (k.vel[0] / sp) * dv; k.vel[2] -= (k.vel[2] / sp) * dv; }
    k.yawRate = k.steer * 1.1;
    k.yaw = wrap(k.yaw + k.yawRate * h);
  }
  const lip = k.grounded && hitsLip(k.pos, k.vel, h);
  // On the curved face, hold Space through the lip for an extra pop.
  if (k.grounded && (lip || (c.hop && !rampHeight(k.pos[0], k.pos[2])))) {
    k.vel[1] = gx * k.vel[0] + gz * k.vel[2] + (lip ? launchSpeed(lip, k.vel, inp.jump) : 4.8);
    k.takeoff = lip || undefined;
    k.hopping = true; k.grounded = false;
  }

  k.pos[0] += k.vel[0] * h; k.pos[2] += k.vel[2] * h;
  // head-on into a wall or a trunk over ~4 m/s is a crash; a glancing blow slides along it
  if (collide(k, w, 0.45) > 4) return 'crash';
  const gy = g.groundAt(k.pos[0], k.pos[2]);
  const sp = Math.hypot(k.vel[0], k.vel[2]);
  const cushion = k.takeoff?.pop ?? 0;
  const imp = vertical(k, h, gy, gx, gz, 0.06 + 0.0005 * sp * sp);
  if (imp > 0) {
    const off = Math.abs(wrap(yawOf(k.vel) - k.yaw));
    if (imp > Math.max(off < 25*DEG ? 16 : 9, cushion + 4.5) || (sp > 3 && off > 45 * DEG)) return 'crash';
    const keep = 1 - (cushion ? 0.008 : 0.016) * imp;
    k.vel[0] *= keep; k.vel[2] *= keep;
    // land a little crooked and the bike straightens up under you
    k.yaw = wrap(k.yaw + wrap(yawOf(k.vel) - k.yaw) * 0.5);
    k.squash = Math.max(k.squash, clamp(imp / 6, 0, 1));
  }
  k.squash *= Math.exp(-h * 5);
  // pose: tuck with Shift (or standing attack position when fast), lean tan(phi) = v omega / g, pitch with the slope
  const tuck = inp.boost ? 0.8 : sp > 8 && pedal === 0 ? 0.4 : 0.15;
  k.crouch += (Math.min(1, tuck + k.squash * 0.6) - k.crouch) * ease(h, 0.12);
  k.roll += ((k.grounded ? leanFor(sp, k.yawRate, 0.75) : k.roll * 0.98) - k.roll) * ease(h, 0.052);
  const along = gx * Math.sin(k.yaw) - gz * Math.cos(k.yaw);
  if (k.grounded) k.pitch += (Math.atan(along) - k.pitch) * ease(h, 0.08);
  return undefined;
}
