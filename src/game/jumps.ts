import type { Vec3 } from './types';

export type Lip = { x: number; z: number; yaw: number; pop: number; width: number };
type Feature = [distance: number, right: number, pop: number, turn?: number];

function line(name: string, hint: string, x: number, z: number, yaw: number, features: Feature[]) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const point = (d: number, r: number) => ({ x: x + d*s + r*c, z: z - d*c + r*s });
  const jumps: Lip[] = features.map(([d, r, pop, turn = 0]) => ({
    ...point(d, r), yaw: yaw + turn, pop, width: 4.5,
  }));
  return { name, hint, x, z, yaw, jumps, point };
}

// Local metres down the fall line and across it. Paired lips are alternative lines.
export const LINES = [
  line('Meadow Flow', 'Warm up on rollers · split left for air', 800, -560, .7919, [
    [42, 0, 6], [112, -5, 8], [118, 6, 5.6], [189, 1, 6.8], [258, 0, 6], [336, -2, 8],
  ]),
  line('Double Take', 'Choose a side · cross back for the double', -440, -4040, 1.0644, [
    [48, 0, 7], [128, -9, 8.4, -.11], [128, 9, 6, .11], [210, -14, 6], [201, 14, 7.8], [266, -4, 6], [284, 7, 7], [358, 0, 8.5],
  ]),
  line('High Wire', 'Long gaps · tuck for the big drops', 1120, -9200, 1.1746, [
    [46, 0, 8], [147, 0, 8.7], [235, -8, 9, -.12], [245, 6, 6.4], [336, -4, 9],
  ]),
  line('The Switch', 'Carve right then swing wide left', 2520, 560, .9874, [
    [40, 0, 6.2], [117, 12, 7.4, .13], [182, 18, 5.6], [259, 4, 7, -.23], [345, -18, 8.3, -.24],
  ]),
];

export const PARK = LINES.flatMap(l => l.jumps);
export const PADS: Lip[] = [
  { x: 16, z: -28, yaw: 0.408 },
  { x: 28, z: -56, yaw: 0.408 },
  { x: 7, z: -43, yaw: -2.55 },
  { x: 2795, z: -3199, yaw: -1.92 },
].map(l => ({ ...l, width: 3, pop: 6.4 }));
// Side hits just outside the main descent. Leave the piste clear.
export const ROCKS: Lip[] = [
  [2033.95,-8395.81,-3.012,9], [2029,-8130,2.369,10], [2180,-7981,2.301,8.5],
  [2313,-7462,3.118,9], [2331,-7079,-2.617,9.5], [1963,-6552,-2.542,9],
  [1955.19,-6104.15,2.704,8.5],
].map(([x,z,yaw,pop]) => ({ x, z, yaw, pop, width: 4.5 }));
export const BANKS = [...PARK, ...ROCKS];
export const JUMPS = [...PADS, ...BANKS];

// The painted lip is the launch plane. Crossing it sideways or backwards is safe.
export function hitsLip(pos: Vec3, vel: Vec3, dt: number) {
  for (const lip of JUMPS) {
    const x = pos[0] - lip.x, z = pos[2] - lip.z;
    if (Math.abs(x) > 6 || Math.abs(z) > 6) continue;
    const s = Math.sin(lip.yaw), c = Math.cos(lip.yaw);
    const along = x * s - z * c, speed = vel[0] * s - vel[2] * c;
    if (along <= 0 && speed > 4 && along + speed * dt > 0 && Math.abs(x * c + z * s) <= lip.width) return lip;
  }
}

// An eight metre curved approach with feathered shoulders and a short runout.
// Both the mesh and contact height use this cross section. Keep the underlying
// grade for gravity so the kicker redirects speed without braking the rider.
export function rise(lip: Lip, back: number, across: number) {
  const edge = Math.min(1, Math.max(0, lip.width + 1 - Math.abs(across)));
  const profile = back < 0 ? Math.max(0, 1 + back/3) : Math.max(0, 1 - back/8) ** 2;
  return edge * profile * (lip.pop >= 7.5 ? 1.5 : 1);
}

export function rampHeight(x: number, z: number) {
  for (const lip of BANKS) {
    const dx = x - lip.x, dz = z - lip.z;
    if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue;
    const s = Math.sin(lip.yaw), c = Math.cos(lip.yaw);
    const h = rise(lip, dz*c - dx*s, dx*c + dz*s);
    if (h) return h;
  }
  return 0;
}

export function launchSpeed(lip: Lip, vel: Vec3, pop: boolean) {
  if (lip.width === 3) return lip.pop;
  const approach = vel[0]*Math.sin(lip.yaw) - vel[2]*Math.cos(lip.yaw);
  return lip.pop * Math.min(1.04, .41 + approach * .031) + (pop ? .85 : 0);
}
