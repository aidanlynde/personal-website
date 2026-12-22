// Paragliding, ported from the site's game: a game-tuned wing (trim, speed bar, dive and flare), bank that follows
// the controls with a pendulum lag, sink growing in turns, the day's wind. Over the landing meadow the air sinks, so
// every flight comes down there; touching the snow puts you straight onto your skis.
import { approach, clamp, ease, forward, G, lerp, wrap } from '../math';
import type { Ctx, Kin, Outcome } from './common';

export const TRIM = 21, MIN_SINK_V = 9, STALL = 6, BAR = 40;
export const LAUNCH = 1.4;

export function sinkAt(V: number) {
  if (V >= TRIM) return 1.5 + 0.25 * (V - TRIM);
  if (V >= MIN_SINK_V) return 1.1 + 0.4 * ((V - MIN_SINK_V) / (TRIM - MIN_SINK_V)) ** 2;
  return 1.1 + 1.6 * ((MIN_SINK_V - V) / (MIN_SINK_V - STALL)) ** 2;
}

export type Wing = { V: number; bank: number; open: number; launch: number; grace: number; brakeL: number; brakeR: number };
export const newWing = (): Wing => ({ V: 0, bank: 0, open: 0, launch: LAUNCH, grace: 0, brakeL: 0, brakeR: 0 });

export function stepGlide(k: Kin, wg: Wing, h: number, c: Ctx): Outcome {
  const { w, inp } = c, g = w.course;
  const bar = clamp(Math.max(inp.move[1], inp.throttle ?? 0), 0, 1);
  k.steer = approach(k.steer, inp.move[0], h * 6);
  k.brake = approach(k.brake, clamp(inp.brakeAmt ?? (inp.brake ? 1 : 0), 0, 1), h * 4);
  wg.brakeL = clamp(k.brake + Math.max(0, -k.steer) * 0.7, 0, 1);
  wg.brakeR = clamp(k.brake + Math.max(0, k.steer) * 0.7, 0, 1);

  if (wg.launch > 0) {
    // inflate and run: the wing rises overhead while you run off the summit
    wg.launch -= h;
    wg.open = clamp(1 - wg.launch / LAUNCH, 0, 1);
    const f = forward(k.yaw), v = 1.5 + 4.5 * wg.open;
    k.vel = [f[0] * v, 0, f[2] * v];
    k.pos[0] += k.vel[0] * h; k.pos[2] += k.vel[2] * h;
    k.pos[1] = g.groundAt(k.pos[0], k.pos[2]);
    k.phase += (v * h * 2 * Math.PI) / 1.6;
    k.grounded = true;
    if (wg.launch <= 0) { wg.V = 8.5; wg.grace = 2; wg.open = 1; k.grounded = false; k.pos[1] += 0.6; }
    return;
  }
  wg.grace = Math.max(0, wg.grace - h);
  const gy = g.groundAt(k.pos[0], k.pos[2]);
  const agl = k.pos[1] - gy;
  const flare = k.brake > 0.5 && agl < 16;
  const target = lerp(lerp(TRIM, BAR, bar), flare ? 5.2 : 9, k.brake);
  wg.V += (target - wg.V) * ease(h, flare ? 0.32 : 0.74);
  wg.bank += (k.steer * (0.85 + 0.24 * bar) - wg.bank) * ease(h, 0.19);
  const omega = G * Math.tan(wg.bank) / clamp(wg.V, 9, 18);
  k.yaw = wrap(k.yaw + omega * h);
  k.yawRate = omega;
  // the meadow's sinking air brings every flight down onto the snow
  const meadow = k.pos[2] < g.landing.z0 ? 2.5 + Math.max(0, g.landing.z0 - k.pos[2]) * 0.05 : 0;
  const sink = sinkAt(wg.V) + Math.abs(wg.bank) * 4 + (inp.boost ? 9 : bar * 4) + meadow;
  const vy = flare ? -1.1 : -sink;
  k.vel[1] += (vy - k.vel[1]) * ease(h, flare ? 0.13 : 0.32);
  const f = forward(k.yaw), wind = g.wind;
  k.vel[0] = f[0] * wg.V + wind[0];
  k.vel[2] = f[2] * wg.V + wind[2];
  k.pos[0] += k.vel[0] * h; k.pos[1] += k.vel[1] * h; k.pos[2] += k.vel[2] * h;
  k.grounded = false;
  k.air += h;

  const floor = g.groundAt(k.pos[0], k.pos[2]);
  if (k.pos[1] <= floor) {
    if (wg.grace > 0) { k.pos[1] = floor + 0.05; k.vel[1] = Math.max(0, k.vel[1]); }
    else { k.pos[1] = floor; k.grounded = true; return 'snow'; }
  }
  // trees are only a problem down low
  if (agl < 12) {
    const o = w.obstacles.resolve(k.pos[0], k.pos[2], 0.8);
    if (o.hit) return 'crash';
  }
  k.roll += (wg.bank * 0.9 - k.roll) * ease(h, 0.1);
  k.pitch += ((inp.boost ? -0.6 : -0.15 * bar + 0.2 * k.brake) - k.pitch) * ease(h, 0.3);
  k.crouch = 0.3 * k.brake;
  k.phase += h * 1.5;
  return undefined;
}
