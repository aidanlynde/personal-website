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
    [42, 0, 6], [112, -5, 8], [118, 6, 5.6], [189, 1, 6.8], [258, 0, 6], [342, -2, 8],
  ]),
  line('Double Take', 'Choose a side · cross back for the double', -440, -4040, 1.0644, [
    [48, 0, 7], [128, -9, 8.4, -.11], [128, 9, 6, .11], [210, -14, 6], [201, 14, 7.8], [266, -4, 6], [284, 7, 7], [358, 0, 8.5],
  ]),
  line('High Wire', 'Long gaps · tuck for the big drops', 1120, -9200, 1.1746, [
    [50, 0, 8], [147, 0, 8.7], [235, -8, 9, -.12], [245, 6, 6.4], [336, -4, 9],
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
export const JUMPS = [...PADS, ...PARK];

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
