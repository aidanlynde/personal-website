// Skiing, ported from the site's game. The angle between the skis and the travel decides everything. Under ~6 deg
// the edge holds and the velocity follows the skis (carving, radius from the sidecut and the edge angle); past it the
// skis skid with lateral friction growing to a full skid by ~11 deg, which scrubs speed. S swings them across for a
// hockey stop, Shift tucks (less drag, wider turns), W skates on the flat. Kickers launch you; land straight.
import type { Surface } from '../course';
import { approach, clamp, DEG, ease, forward, G, leanFor, lerp, rightOf, smooth, wrap, yawOf } from '../math';
import { collide, grad, hitsLip, launchSpeed, vertical, type Ctx, type Kin, type Outcome } from './common';

/** snow friction mu, extra drag from powder (1/m) and roughness, by surface */
const SNOW: Record<Surface, [number, number, number]> = {
  piste: [0.04, 0, 0.05], offpiste: [0.045, 0.0018, 0.35], forest: [0.1, 0.005, 0.5],
};

const DRAG = 0.0032, DRAG_TUCK = 0.0016;

function edgeGrip(a: number) {
  return lerp(1.3, 0.45, smooth(4, 15, a / DEG));
}

/** Wind-packed snow, mirrored by the terrain shader: -1 polished ice .. +1 powder. */
export function snowAt(x: number, z: number, nx: number, ny: number, nz: number) {
  const drift = Math.sin(x * 0.043 + z * 0.021) + 0.6 * Math.sin(z * 0.063 - x * 0.02) + 0.35 * Math.sin(x * 0.117 + z * 0.084);
  return clamp(drift + 0.65 * nx - 0.45 * nz - 1.5 * (1 - ny), -1, 1);
}

export function stepSki(k: Kin, h: number, c: Ctx): Outcome {
  const { w, inp, here } = c, g = w.course;
  const [baseMu, powderBase] = SNOW[here.surf];
  const powder = powderBase + Math.max(0, g.conditions.powder) * 0.0008;
  const [gx, gz] = grad(g, k.pos[0], k.pos[2]);
  const L2 = 1 + gx * gx + gz * gz, cn = 1 / Math.sqrt(L2);
  const tuck = inp.boost;
  const skate = Math.max(inp.move[1], inp.throttle ?? 0) > 0.3;
  k.steer = approach(k.steer, inp.move[0], h * (k.steer * inp.move[0] < 0 ? 16 : 10));
  k.brake = approach(k.brake, clamp(inp.brakeAmt ?? (inp.brake ? 1 : 0), 0, 1), h * 11);
  let sp = Math.hypot(k.vel[0], k.vel[2]);
  let skid = 0;

  if (k.grounded) {
    const field = snowAt(k.pos[0], k.pos[2], -gx * cn, cn, -gz * cn);
    const target = here.surf === 'piste' ? field * 0.35 : field;
    k.snow = lerp(k.snow, clamp(target + g.conditions.powder * 0.4, -1, 1), ease(h, 0.16));
    const soft = Math.max(0, k.snow), ice = Math.max(0, -k.snow);
    const resistance = tuck ? 0.3 : 1;
    const mu = baseMu * (1 + resistance * (0.15 * soft - 0.25 * ice));
    const travel = sp > 0.5 ? yawOf(k.vel) : k.yaw;
    let a = wrap(k.yaw - travel);
    if (Math.abs(a) > Math.PI / 2) a = wrap(a + Math.PI); // riding switch (tails first)
    let omega: number;
    if (k.brake > 0.3 && sp > 1.2) {
      // hockey stop: swing the skis across the travel; the edges scrub about 0.4 g
      if (!k.stopSide) k.stopSide = Math.abs(k.steer) > 0.1 ? Math.sign(k.steer) : a !== 0 ? Math.sign(a) : 1;
      omega = clamp(wrap(travel + k.stopSide * 1.35 - k.yaw) * 10, -6, 6);
    } else {
      k.stopSide = 0;
      const edge = Math.abs(k.steer) * 60 * DEG;
      const R = Math.max(15 * Math.cos(edge) * (tuck ? 1.4 : 1), (sp * sp) / ((tuck ? 1.15 : 1.45) * G));
      const carve = (k.steer * sp) / R * (1 + 0.06 * soft - 0.15 * ice);
      const pivot = k.steer * 1.7 * clamp(1 - sp / 7, 0, 1);
      omega = Math.abs(pivot) > Math.abs(carve) ? pivot : carve;
      if (Math.abs(k.steer) < 0.1 && sp > 1) omega -= Math.sign(a) * Math.min(Math.abs(a) * 6, 2.5);
    }
    const response = k.brake > 0.3 ? 0.018 : omega * k.yawRate < 0 ? 0.025 : 0.055;
    omega = lerp(k.yawRate, omega, ease(h, response));
    k.yaw = wrap(k.yaw + omega * h);
    k.yawRate = omega;
    const f = forward(k.yaw), r = rightOf(k.yaw);
    let vf = k.vel[0] * f[0] + k.vel[2] * f[2], vr = k.vel[0] * r[0] + k.vel[2] * r[2];
    const along = gx * f[0] + gz * f[2];
    vf += (-G * along / L2) * h;
    if (skate && k.brake < 0.3 && vf > -0.5) {
      const glide = smooth(-0.22, -0.04, along);
      const push = (tuck ? 9 : 7.2) * clamp(1 - Math.max(0, vf) / ((tuck ? 32 : 24) + glide * 6), 0, 1);
      const grade = 1 - smooth(0.2, 0.65, along);
      vf += (push + mu * G * cn * clamp(1 - Math.abs(vf) / 10, 0, 1)) * grade * h;
      k.phase += h * 2 * Math.PI * 1.1 * (1 - smooth(4, 10, sp));
    }
    const carry = (1 - smooth(0.07, 0.28, Math.abs(along))) * (1 - smooth(0.045, 0.1, mu));
    const kd = ((tuck ? DRAG_TUCK : DRAG) + (powder + resistance * (0.0014 * soft - 0.5 * powder * ice)) * (tuck ? 0.65 : 1)) * (1 - 0.48 * carry);
    const plough = k.brake * (sp <= 1.2 ? 5 : 3);
    const loss = (mu * G * cn * (1 - 0.35 * carry) + kd * vf * vf + plough + k.brake * Math.abs(vf) * 0.5) * h;
    vf = Math.abs(vf) <= loss ? 0 : vf - Math.sign(vf) * loss;
    const ang = sp < 0.5 ? 0 : Math.atan2(Math.abs(vr), Math.abs(vf) + 1e-3);
    vr += (-G * (gx * r[0] + gz * r[2]) / L2) * h;
    const load = (1 - smooth(0.05, 0.45, k.brake)) * (1 - smooth(15 * DEG, 50 * DEG, ang));
    const grip = lerp(edgeGrip(ang) + 0.36 * k.brake, 1.95 + 0.15 * soft - 0.36 * ice, load);
    const cap = (grip * G * Math.max(cn, 0.84) + kd * vr * vr) * h;
    vr = Math.abs(vr) <= cap ? 0 : vr - Math.sign(vr) * cap;
    k.vel[0] = vf * f[0] + vr * r[0];
    k.vel[2] = vf * f[2] + vr * r[2];
    skid = smooth(5 * DEG, 20 * DEG, ang);
  } else {
    const dv = DRAG * sp * sp * h;
    if (sp > 1e-3) { k.vel[0] -= (k.vel[0] / sp) * dv; k.vel[2] -= (k.vel[2] / sp) * dv; }
    k.yawRate = k.steer * (k.hopping || k.air > 0.35 ? 2.5 : 0.45);
    k.yaw = wrap(k.yaw + k.yawRate * h);
  }
  const lip = k.grounded && hitsLip(g, k.pos, k.vel, h);
  if (k.grounded && (lip || (c.hop && !g.rampHeight(k.pos[0], k.pos[2])))) {
    k.vel[1] = gx * k.vel[0] + gz * k.vel[2] + (lip ? launchSpeed(lip, k.vel, inp.jump) : 4.9);
    k.takeoff = lip || undefined;
    k.hopping = true; k.grounded = false;
  }

  k.pos[0] += k.vel[0] * h; k.pos[2] += k.vel[2] * h;
  if (collide(k, w, 0.45) > 5) return 'crash';
  const gy = g.groundAt(k.pos[0], k.pos[2]);
  sp = Math.hypot(k.vel[0], k.vel[2]);
  const cushion = k.takeoff?.pop ?? 0;
  const tangent = gx * k.vel[0] + gz * k.vel[2];
  const gap = k.pos[1] + k.vel[1] * h - gy;
  const follow = k.grounded && !k.hopping && gap < h * (2 + sp * 0.32) && tangent >= k.vel[1] - 3 - sp * 0.42;
  if (follow) {
    k.pos[1] = gy;
    k.vel[1] = clamp(tangent, -sp * 1.2, sp * 0.85);
    k.air = 0;
  }
  const imp = follow ? 0 : vertical(k, h, gy, gx, gz, 0);
  if (imp > 0) {
    // skis are symmetric: landing switch is fine, landing sideways is not
    const off = Math.abs(wrap(2 * (yawOf(k.vel) - k.yaw))) / 2;
    const absorption = (here.surf === 'piste' && off < 25 * DEG ? 14 : 9) + Math.max(0, g.conditions.powder) * 2;
    if (imp > Math.max(absorption, cushion + 4.5) || (sp > 4 && off > 60 * DEG)) return 'crash';
    const keep = 1 - (cushion ? 0.008 : 0.025) * imp;
    k.vel[0] *= keep; k.vel[2] *= keep;
    k.squash = Math.max(k.squash, clamp(imp / 7, 0, 1));
  }
  k.squash *= Math.exp(-h * 5);
  k.slide = skid > 0.5;
  const stance = tuck ? 1 : lerp(0.2 + 0.25 * Math.abs(k.steer), 0.5, skid);
  k.crouch += (Math.min(1, stance + k.squash * 0.5) - k.crouch) * ease(h, 0.12);
  k.roll += ((k.grounded ? leanFor(sp, k.yawRate, 1.05) : k.roll * 0.98) - k.roll) * ease(h, 0.1);
  const alongP = gx * Math.sin(k.yaw) - gz * Math.cos(k.yaw);
  if (k.grounded) k.pitch += (Math.atan(alongP) - k.pitch) * ease(h, 0.08);
  return undefined;
}
