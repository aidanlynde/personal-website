import { HALF_RAIL, offset, RAILS } from '../features';
import { approach, clamp, type Ctx, type Kin } from './common';

export function stepGrind(k: Kin, h: number, { w, hop, inp }: Ctx) {
  const ground = w.ground.groundAt;
  for (const rail of RAILS) {
    if (k.grind && k.grind !== rail) continue;
    const dx = k.pos[0]-rail.x, dz = k.pos[2]-rail.z;
    if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
    const s = Math.sin(rail.yaw), c = Math.cos(rail.yaw);
    const d = dx*s - dz*c, across = dx*c + dz*s;
    const speed = k.vel[0]*s - k.vel[2]*c;
    if (!k.grind) {
      if (Math.abs(d) > HALF_RAIL || Math.abs(across) > (rail.kind === 'box' ? 1.12 : .85) || speed < 3 ||
          speed < .9*Math.hypot(k.vel[0], k.vel[2]) || hop || Math.abs(inp.move[0]) > .5) continue;
      const gap = k.pos[1] - ground(k.pos[0], k.pos[2]);
      if (k.grounded ? d > -HALF_RAIL + 1 : gap < .4 || gap > .8 || k.vel[1] > 0) continue;
      k.grind = rail;
      k.grounded = true;
      k.air = k.steer = k.roll = k.yawRate = 0;
      k.hopping = false;
      k.takeoff = undefined;
    }
    const next = d + speed*h;
    const { x, z } = offset(rail, next, approach(across, 0, 6*h));
    const y = ground(x,z) + .7;
    const slope = clamp(ground(k.pos[0],k.pos[2]) - ground(x,z), -speed*h, speed*h);
    k.pos = [x, approach(k.pos[1] - slope, y, 7*h), z];
    k.yaw = rail.yaw;
    k.pitch = Math.atan2(-slope, speed*h);
    k.crouch = .55;
    k.vel = [speed*s, -slope/h, -speed*c];
    if (next >= HALF_RAIL || hop || inp.brake) {
      k.grind = undefined;
      k.grounded = false;
      k.hopping = true;
      k.vel[1] += hop ? 5 : 2;
    }
    return true;
  }
  return false;
}
