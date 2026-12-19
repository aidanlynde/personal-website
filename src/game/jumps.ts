import type { Vec3 } from './types';

// The painted lip is the launch plane. Local forward is -Z at yaw zero.
export const JUMPS = [
  { x: 16, z: -28, yaw: 0.408 },
  { x: 28, z: -56, yaw: 0.408 },
  { x: 7, z: -43, yaw: -2.55 },
  { x: 2795, z: -3199, yaw: -1.92 },
];
export function hitsLip(pos: Vec3, vel: Vec3, dt: number) {
  for (const lip of JUMPS) {
    const x = pos[0] - lip.x, z = pos[2] - lip.z;
    if (Math.abs(x) > 4 || Math.abs(z) > 4) continue;
    const s = Math.sin(lip.yaw), c = Math.cos(lip.yaw);
    const along = x * s - z * c, speed = vel[0] * s - vel[2] * c;
    if (along <= 0 && speed > 4 && along + speed * dt > 0 && Math.abs(x * c + z * s) <= 3) return true;
  }
  return false;
}
