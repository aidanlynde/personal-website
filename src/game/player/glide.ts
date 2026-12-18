// Paragliding: a game-tuned wing (trim 37 km/h, min sink 1.1 m/s at 30, stall ~24, speed bar to 50; glide ~7),
// bank that follows the controls with a pendulum lag, sink growing in turns, a constant SW wind, ridge lift on
// windward slopes and a handful of thermals over sunny slopes. Flare with S near the ground; touch down gently and
// walk away, harder and you tumble (no damage). Terrain and trees cannot be flown through.
import type { Ground, Season, Vec3 } from '../types';
import { forward } from '../types';
import { approach, clamp, collide, DEG, ease, G, grad, lerp, smooth, wrap, type Ctx, type Kin, type Outcome } from './common';

/**
 * The wind, constant everywhere: 4 m/s from the SW (bearing 225), in the world frame. route.json's georef maps
 * world to LV95 as E = x cos(yaw) - z sin(yaw), N = -x sin(yaw) - z cos(yaw) with yaw = 237.03 deg, a reflection
 * that is its own inverse, so the same formula takes (E, N) back to (x, z).
 */
export const WIND: Vec3 = (() => {
  const yaw = 237.0337 * DEG, to = 45 * DEG, e = Math.sin(to), n = Math.cos(to);
  return [4 * (e * Math.cos(yaw) - n * Math.sin(yaw)), 0, 4 * (-e * Math.sin(yaw) - n * Math.cos(yaw))];
})();

export type Thermal = {
  /** core position on the ground plane */
  x: number; z: number;
  /** climb in the core, m/s (a gaussian core of radius R, with slight sink around it) */
  w0: number; R: number;
  /** world y where it tops out (cloud base) */
  top: number;
};

/**
 * Thermals over sunny slopes (south-west facing, 30-36 deg, facing route.json's sunDir; picked from the terrain by
 * a script and fixed here so everyone agrees where they are: mark them with circling birds).
 */
export const THERMALS: Thermal[] = [
  { x: 1100, z: -1700, w0: 2.5, R: 90, top: 810 }, // above Sunnegga
  { x: 800, z: -200, w0: 3.0, R: 100, top: 1350 }, // Rothorn's sunny flank
  { x: -2800, z: -1200, w0: 2.8, R: 110, top: 1800 }, // Hohtälli
  { x: -1800, z: -4000, w0: 3.5, R: 120, top: 1450 }, // below Gornergrat
  { x: -500, z: -5700, w0: 2.2, R: 80, top: 900 }, // Riffelberg
  { x: 3900, z: -6100, w0: 2.6, R: 90, top: 1200 }, // across the valley, above Hirli
  { x: 1600, z: -11200, w0: 3.2, R: 100, top: 1900 }, // the Matterhorn's east flank
  { x: -1100, z: -11600, w0: 2.4, R: 70, top: 1500 }, // toward the Theodul
];

/**
 * The air at a point: vertical speed (m/s, + up) from thermals and ridge lift (a little sink in the lee), and the
 * horizontal wind there. Thermal columns stand straight up (birds can circle over the THERMALS points at any height),
 * and in a core the drift fades (arcade, not real: a real core leans and drifts with the wind, which a keyboard
 * pilot circling at a fixed bank could never stay in).
 */
export function air(x: number, y: number, z: number, g: Ground, season: Season): { w: number; wind: Vec3 } {
  const agl = y - g.groundAt(x, z);
  let w = 0, calm = 0;
  for (const t of THERMALS) {
    const dx = x - t.x, dz = z - t.z, r2 = dx * dx + dz * dz;
    if (r2 > 9 * t.R * t.R) continue;
    const q = Math.sqrt(r2) / t.R, band = smooth(5, 60, agl) * (1 - smooth(t.top - 200, t.top, y));
    const core = Math.exp(-q * q);
    w += t.w0 * (core - 0.25 * Math.exp(-(((q - 1.8) / 0.6) ** 2))) * band * (season === 'winter' ? 0.6 : 1);
    calm = Math.max(calm, core * band);
  }
  // ridge lift: the wind deflected up a slope that rises into it (sampled a little upwind, over 60 m)
  const U = Math.hypot(WIND[0], WIND[2]), ux = WIND[0] / U, uz = WIND[2] / U, px = x - ux * 40, pz = z - uz * 40;
  const s = (g.groundAt(px + ux * 30, pz + uz * 30) - g.groundAt(px - ux * 30, pz - uz * 30)) / 60;
  w += U * (s / Math.sqrt(1 + s * s)) * (s > 0 ? 1 : 0.5) * Math.exp(-Math.max(0, agl) / 150);
  const k = 1 - 0.85 * calm;
  return { w, wind: [WIND[0] * k, 0, WIND[2] * k] };
}

/** Vertical air speed at a point (m/s, + up), for anyone who wants to show it. */
export const airAt = (x: number, y: number, z: number, g: Ground, season: Season) => air(x, y, z, g, season).w;

export const TRIM = 37 / 3.6, MIN_SINK_V = 30 / 3.6, STALL = 24 / 3.6, BAR = 50 / 3.6;
/** seconds to inflate the wing and run off */
export const LAUNCH = 1.4;

/** the polar: sink (m/s) at airspeed V, wings level. 1.5 at trim (glide ~7), 1.1 at 30 km/h, ~2.4 on full bar */
export function sinkAt(V: number) {
  if (V >= TRIM) return 1.5 + 0.25 * (V - TRIM);
  if (V >= MIN_SINK_V) return 1.1 + 0.4 * ((V - MIN_SINK_V) / (TRIM - MIN_SINK_V)) ** 2;
  return 1.1 + 1.6 * ((MIN_SINK_V - V) / (MIN_SINK_V - STALL)) ** 2;
}

export type Wing = {
  /** airspeed, m/s; bank, radians; how open the canopy is 0..1 */
  V: number; bank: number; open: number;
  /** seconds of inflation left, then a moment of grace where the ground only lifts you (still running) */
  launch: number; grace: number;
  brakeL: number; brakeR: number;
};
export const newWing = (): Wing => ({ V: 0, bank: 0, open: 0, launch: LAUNCH, grace: 0, brakeL: 0, brakeR: 0 });

export function stepGlide(k: Kin, wg: Wing, h: number, c: Ctx): Outcome {
  const { w, inp } = c, g = w.ground;
  const bar = clamp(Math.max(inp.move[1], inp.throttle ?? 0), 0, 1);
  k.steer = approach(k.steer, inp.move[0], h * 6);
  k.brake = approach(k.brake, clamp(inp.brakeAmt ?? (inp.brake ? 1 : 0), 0, 1), h * 4);
  wg.brakeL = clamp(k.brake + Math.max(0, -k.steer) * 0.7, 0, 1);
  wg.brakeR = clamp(k.brake + Math.max(0, k.steer) * 0.7, 0, 1);

  if (wg.launch > 0) {
    // inflate and run: the wing rises overhead while you run off down the slope
    wg.launch -= h;
    wg.open = clamp(1 - wg.launch / LAUNCH, 0, 1);
    const f = forward(k.yaw), v = 1.5 + 4.5 * wg.open;
    k.vel = [f[0] * v, 0, f[2] * v];
    k.pos[0] += k.vel[0] * h; k.pos[2] += k.vel[2] * h;
    collide(k, w, 0.4);
    k.pos[1] = g.groundAt(k.pos[0], k.pos[2]);
    k.phase += (v * h * 2 * Math.PI) / 2.6;
    k.grounded = true;
    if (wg.launch <= 0) { wg.V = 8.5; wg.grace = 2; wg.open = 1; k.grounded = false; k.pos[1] += 0.6; }
    return;
  }
  wg.grace = Math.max(0, wg.grace - h);
  const roofHere = w.obstacles?.roofAt(k.pos[0], k.pos[2]) ?? null;
  const agl = k.pos[1] - Math.max(g.groundAt(k.pos[0], k.pos[2]), roofHere ?? -Infinity);

  // airspeed: trim, speed bar, brakes; the flare (brakes near the ground) slows the wing faster and deeper
  const flare = k.brake > 0.5 && agl < 8;
  const Vt = k.brake > 0.02 ? lerp(TRIM, flare ? 5.2 : 7.2, k.brake) : lerp(TRIM, BAR, bar);
  const V0 = wg.V;
  wg.V += (Vt - wg.V) * ease(h, flare ? 0.7 : 1.3);
  wg.V = Math.max(wg.V, flare ? 5 : STALL);
  const dVdt = (wg.V - V0) / h;
  // bank follows the input with the pendulum's ~0.6 s lag; turn rate g tan(bank) / V; sink x n^1.5. A turn on the
  // speed bar winds up into a spiral dive (~63 deg, ~8 m/s down): the summit is 1.9 km above the valley at glide 7
  wg.bank += (k.steer * (0.75 + 0.35 * bar) - wg.bank) * ease(h, 0.32);
  const n = 1 / Math.max(0.3, Math.cos(wg.bank));
  const omega = (G * Math.tan(wg.bank)) / Math.max(4, wg.V);
  k.yaw = wrap(k.yaw + omega * h);
  k.yawRate = omega;
  // vertical: the polar, the energy traded by speeding up or slowing down (that is the flare), and the air itself
  const a = air(k.pos[0], k.pos[1], k.pos[2], g, w.season);
  // in the flare the wing flies below its stall speed on ground effect and the round-out: it does not drop out
  const vy = -(flare ? Math.min(sinkAt(wg.V), 1.6) : sinkAt(wg.V)) * n ** 1.5 - (0.85 * wg.V * dVdt) / G + a.w;
  k.vel[1] += (vy - k.vel[1]) * ease(h, 0.35);
  const f = forward(k.yaw);
  k.vel[0] = f[0] * wg.V + a.wind[0];
  k.vel[2] = f[2] * wg.V + a.wind[2];
  k.pos[0] += k.vel[0] * h; k.pos[1] += k.vel[1] * h; k.pos[2] += k.vel[2] * h;
  k.grounded = false;
  k.air += h;

  // trees and walls, when low over them (water is not an obstacle from the air)
  const roof = w.obstacles?.roofAt(k.pos[0], k.pos[2]) ?? null;
  const gy = g.groundAt(k.pos[0], k.pos[2]);
  if (w.obstacles && agl < 20 && c.here.surf !== 'water' && (roof === null || k.pos[1] < roof)) {
    const o = w.obstacles.resolve(k.pos[0], k.pos[2], 0.8);
    if (o.hit && (roof !== null || k.pos[1] - gy < 16)) return 'crash';
  }
  // the ground (or a roof): a gentle touchdown puts you on your feet, a hard one tumbles you
  const floor = roof !== null ? Math.max(gy, roof) : gy;
  if (k.pos[1] <= floor) {
    if (wg.grace > 0) { k.pos[1] = floor + 0.05; k.vel[1] = Math.max(0, k.vel[1]); }
    else {
      const [gx, gz] = grad(g, k.pos[0], k.pos[2]);
      const impact = (gx * k.vel[0] + gz * k.vel[2] - k.vel[1]) / Math.sqrt(1 + gx * gx + gz * gz);
      k.pos[1] = floor;
      k.grounded = true;
      return impact < 2 && Math.hypot(k.vel[0], k.vel[2]) < 8.5 ? 'land' : 'crash';
    }
  }
  // pose: the pilot swings with the wing, nose down on the bar, back on the brakes
  k.roll += (wg.bank * 0.9 - k.roll) * ease(h, 0.1);
  k.pitch += (-0.15 * bar + 0.2 * k.brake - k.pitch) * ease(h, 0.3);
  k.crouch = 0.3 * k.brake;
  k.phase += h * 1.5;
  return undefined;
}
