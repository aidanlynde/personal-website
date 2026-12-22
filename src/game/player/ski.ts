// Skiing (winter): the angle between the skis and the travel decides everything. Under ~6 deg the edge holds and
// the velocity follows the skis (carving, radius from the sidecut and the edge angle); past it the skis skid with
// lateral friction growing to a full skid by ~11 deg, which scrubs speed. S swings them across for a hockey stop,
// Shift tucks (less drag, wider turns), W skates on the flat. Jumps and landings as the bike, a little kinder.
import { hitsLip, launchSpeed, rampHeight } from '../jumps';
import type { Surface } from '../types';
import { forward, rightOf, yawOf } from '../types';
import { approach, clamp, collide, DEG, ease, G, grad, leanFor, lerp, smooth, vertical, wrap, type Ctx, type Kin, type Outcome } from './common';

/** snow friction mu, extra drag from powder (1/m) and how rough it rides, by surface */
const SNOW: Partial<Record<Surface, [number, number, number]>> = {
  piste: [0.04, 0, 0.05], offpiste: [0.043, 0.0015, 0.35], meadow: [0.043, 0.0015, 0.35], glacier: [0.06, 0.001, 0.2],
  forest: [0.12, 0.006, 0.5], path: [0.1, 0, 0.2], bikeTrail: [0.1, 0, 0.2], road: [0.25, 0, 0.3],
  rock: [0.35, 0, 0.9], scree: [0.3, 0, 0.8],
};
export const skiSurface = (s: Surface) => SNOW[s] ?? [0.043, 0.0015, 0.35];

/** drag k (1/m) = drag area (0.6 m^2 upright, 0.25 tucked) x 0.01 */
const DRAG = 0.0032, DRAG_TUCK = 0.0016;

/** lateral grip, in g, by the skis' angle to the travel: an edge holds, lets go past ~6 deg, full skid by 11 */
function edgeGrip(a: number) {
  const d = a / DEG;
  return lerp(1.3, .45, smooth(4, 15, d));
}

// Same wind field as TERRAIN_FRAG. Lee slopes collect snow and exposed
// faces scour down to hardpack. Signed from polished ice (-1) to powder (+1).
export function snowAt(x: number, z: number, nx: number, ny: number, nz: number) {
  const drift = Math.sin(x*.043 + z*.021) + .6*Math.sin(z*.063 - x*.02) + .35*Math.sin(x*.117 + z*.084);
  return clamp(drift + .65*nx - .45*nz - 1.5*(1-ny), -1, 1);
}

export function stepSki(k: Kin, h: number, c: Ctx, fromWing = false): Outcome {
  const { w, inp, here } = c, g = w.ground;
  const [baseMu, powder] = skiSurface(here.surf);
  const [gx, gz] = grad(g, k.pos[0], k.pos[2]);
  const L2 = 1 + gx * gx + gz * gz, cn = 1 / Math.sqrt(L2);
  const tuck = inp.boost;
  const skate = Math.max(inp.move[1], inp.throttle ?? 0) > 0.3;
  k.steer = approach(k.steer, inp.move[0], h * (k.steer * inp.move[0] < 0 ? 16 : 10));
  k.brake = approach(k.brake, clamp(inp.brakeAmt ?? (inp.brake ? 1 : 0), 0, 1), h * 11);
  let sp = Math.hypot(k.vel[0], k.vel[2]);
  let skid = 0;

  if (k.grounded) {
    const field = snowAt(k.pos[0], k.pos[2], -gx*cn, cn, -gz*cn);
    const target = here.surf === 'piste' ? field*.35 : here.surf === 'glacier' ? field*.7-.3 : field;
    k.snow = lerp(k.snow, w.season === 'winter' ? target : 0, ease(h, .16));
    const soft = Math.max(0, k.snow), ice = Math.max(0, -k.snow);
    const resistance = tuck ? .3 : 1;
    const mu = baseMu * (1 + resistance*(.15*soft - .25*ice));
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
      // carve: radius from the sidecut (15 m) and the edge angle, no tighter than ~1.45 g allows (1.15 g tucked)
      const edge = Math.abs(k.steer) * 60 * DEG;
      const R = Math.max(15 * Math.cos(edge) * (tuck ? 1.4 : 1), (sp * sp) / ((tuck ? 1.15 : 1.45) * G));
      const carve = (k.steer * sp) / R * (1 + .06*soft - .15*ice);
      // slow, you pivot the skis instead (a skid turn)
      const pivot = k.steer * 1.7 * clamp(1 - sp / 7, 0, 1);
      omega = Math.abs(pivot) > Math.abs(carve) ? pivot : carve;
      // not steering: turn the skis back toward the travel, ending a skid
      if (Math.abs(k.steer) < 0.1 && sp > 1) omega -= Math.sign(a) * Math.min(Math.abs(a) * 6, 2.5);
    }
    // Build edge pressure progressively, then release quickly across the fall line.
    const response = k.brake > .3 ? .018 : omega * k.yawRate < 0 ? .025 : .055;
    omega = lerp(k.yawRate, omega, ease(h, response));
    k.yaw = wrap(k.yaw + omega * h);
    k.yawRate = omega;
    const f = forward(k.yaw), r = rightOf(k.yaw);
    let vf = k.vel[0] * f[0] + k.vel[2] * f[2], vr = k.vel[0] * r[0] + k.vel[2] * r[2];
    // along the skis: gravity, skating, then snow friction and air drag (losses only slow you)
    const along = gx * f[0] + gz * f[2];
    vf += (-G * along / L2) * h;
    // A skate push must overcome static drag on flat snow, including the hut apron.
    if (skate && k.brake < 0.3 && vf > -0.5) {
      // Longer pole strokes on flats and short rises. Fade out on steeper
      // descents where gravity already supplies the speed.
      const glide = smooth(-.22, -.04, along);
      const push = (tuck ? 9 : 7.2) * clamp(1 - Math.max(0, vf) / ((tuck ? 32 : 24) + glide * 6), 0, 1);
      const grade = 1 - smooth(0.2, 0.65, along);
      vf += (push + mu * G * cn * clamp(1 - Math.abs(vf) / 10, 0, 1)) * grade * h;
      k.phase += h * 2 * Math.PI * 1.1 * (1 - smooth(4, 10, sp));
    }
    // Carry momentum over rolling snow, including between skate pushes.
    const carry = (1 - smooth(.07, .28, Math.abs(along))) * (1 - smooth(.045, .1, mu));
    const kd = ((tuck ? DRAG_TUCK : DRAG) + (powder + resistance*(.0014*soft - .5*powder*ice)) * (tuck ? .65 : 1)) * (1 - .48 * carry);
    const plough = k.brake * (sp <= 1.2 ? 5 : 3);
    const loss = (mu * G * cn * (1 - .35 * carry) + kd * vf * vf + plough + k.brake * Math.abs(vf) * .5) * h;
    vf = Math.abs(vf) <= loss ? 0 : vf - Math.sign(vf) * loss;
    // across: side-slope gravity against the edges
    // (the angle is the motion's, before the side-slope pull: standing across a slope, the edges hold)
    const ang = sp < 0.5 ? 0 : Math.atan2(Math.abs(vr), Math.abs(vf) + 1e-3);
    vr += (-G * (gx * r[0] + gz * r[2]) / L2) * h;
    // A loaded edge has to counter both centrifugal force and downhill
    // pull on a traverse. Release it on brake, then bite again progressively.
    const load = (1 - smooth(.05, .45, k.brake)) * (1 - smooth(15*DEG, 50*DEG, ang));
    const grip = lerp(edgeGrip(ang) + .36*k.brake, 1.95 + .15*soft - .36*ice, load);
    const cap = (grip * G * Math.max(cn, .84) + kd * vr * vr) * h;
    vr = Math.abs(vr) <= cap ? 0 : vr - Math.sign(vr) * cap;
    k.vel[0] = vf * f[0] + vr * r[0];
    k.vel[2] = vf * f[2] + vr * r[2];
    skid = smooth(5 * DEG, 20 * DEG, ang);
  } else {
    const dv = DRAG * sp * sp * h;
    if (sp > 1e-3) { k.vel[0] -= (k.vel[0] / sp) * dv; k.vel[2] -= (k.vel[2] / sp) * dv; }
    k.yawRate = k.steer * (k.hopping || k.air > .35 ? 1.15 : .45);
    k.yaw = wrap(k.yaw + k.yawRate * h);
  }
  const lip = k.grounded && hitsLip(k.pos, k.vel, h);
  // On the curved face, hold Space through the lip for an extra pop.
  if (k.grounded && (lip || (c.hop && !rampHeight(k.pos[0], k.pos[2])))) {
    k.vel[1] = gx * k.vel[0] + gz * k.vel[2] + (lip ? launchSpeed(lip, k.vel, inp.jump) : 4.9);
    k.takeoff = lip || undefined;
    k.hopping = true; k.grounded = false;
  }

  k.pos[0] += k.vel[0] * h; k.pos[2] += k.vel[2] * h;
  if (collide(k, w, 0.45) > 5) return 'crash';
  const gy = g.groundAt(k.pos[0], k.pos[2]);
  sp = Math.hypot(k.vel[0], k.vel[2]);
  const cushion = k.takeoff?.pop ?? 0;
  // Let the edges track rolling snow without interrupting intentional pops.
  const tangent = gx*k.vel[0] + gz*k.vel[2];
  const gap = k.pos[1] + k.vel[1]*h - gy;
  const follow = k.grounded && !k.hopping && gap < h*(2 + sp*.32) && tangent >= k.vel[1] - 3 - sp*.42;
  if (follow) {
    k.pos[1] = gy;
    k.vel[1] = clamp(tangent, -sp*1.2, sp*.85);
    k.air = 0;
  }
  const imp = follow ? 0 : vertical(k, h, gy, gx, gz, 0);
  // Flight speed is resolved once by the same touchdown path as an open wing.
  if (fromWing && k.grounded) return 'snow';
  if (imp > 0) {
    // skis are symmetric: landing switch is fine, landing sideways is not
    const off = Math.abs(wrap(2 * (yawOf(k.vel) - k.yaw))) / 2;
    // Allow a straight runout over steep rolls in the surveyed pistes.
    const absorption = lerp(18 + 2*Math.max(0, k.snow), 9, smooth(20*DEG, 55*DEG, off));
    if (imp > Math.max(absorption, cushion + 4.5) || (sp > 4 && off > 60 * DEG)) return 'crash';
    const keep = 1 - (cushion ? 0.008 : 0.013) * imp;
    k.vel[0] *= keep; k.vel[2] *= keep;
    k.squash = Math.max(k.squash, clamp(imp / 7, 0, 1));
  }
  k.squash *= Math.exp(-h * 5);
  k.slide = skid > 0.5;
  // pose: tuck, a lower stance in a skid, lean tan(phi) = v omega / g, pitch with the slope
  const stance = tuck ? 1 : lerp(0.2 + 0.25 * Math.abs(k.steer), 0.5, skid);
  k.crouch += (Math.min(1, stance + k.squash * 0.5) - k.crouch) * ease(h, 0.12);
  k.roll += ((k.grounded ? leanFor(sp, k.yawRate, 1.05) : k.roll * 0.98) - k.roll) * ease(h, 0.1);
  const along = gx * Math.sin(k.yaw) - gz * Math.cos(k.yaw);
  if (k.grounded) k.pitch += (Math.atan(along) - k.pitch) * ease(h, 0.08);
  return undefined;
}
