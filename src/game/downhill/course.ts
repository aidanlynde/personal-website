// Distances increase downhill. Negative offsets are on the rider's left.
import line from './line.json';
import type { Vec3 } from '../types';
import { clamp, lerp, smooth } from '../player/common';

export const LENGTH = 1440;
export const GATES = [
  [46, 0], [118, 1.75], [188, -1.8], [285, 1.85], [365, -1.8],
  [453, 1.85], [545, -1.8], [650, 1.75], [738, -1.8], [838, 1.75],
  [974, -3.2], [1096, -1.8], [1170, 1.75], [1264, -1.8], [1370, 1.65],
];
export const JUMPS = [225, 604, 990, 1316];
export const SPLIT = [932, 1032];
export const HALF_GATE = 1.45;

// Widen around berms and the fork. The same verge drives grip and the mesh.
export function width(d: number) {
  const fork = smooth(SPLIT[0]-34, SPLIT[0], d) * smooth(SPLIT[1]+34, SPLIT[1], d);
  return 2.35 + .28*Math.sin(d*.121) + .24*Math.sin(d*.047)
    + Math.min(.85, Math.abs(turn(d))*35) + 2.1*fork;
}

function sample(d: number, axis: number) {
  const n = clamp(15 + d / 2, 0, line.length - 1.001), i = Math.floor(n);
  return lerp(line[i][axis], line[i + 1][axis], n - i);
}
export function direction(d: number, range = 5) {
  return Math.atan2(sample(d + range, 0) - sample(d - range, 0), sample(d - range, 2) - sample(d + range, 2));
}
export function turn(d: number) {
  const a = direction(d + 9) - direction(d - 9);
  return Math.atan2(Math.sin(a), Math.cos(a)) / 18;
}
export function surface(d: number, lane: number) {
  const bank = clamp(-turn(d) * 7, -0.2, 0.2);
  const shoulder = smooth(2.7, 5.8, Math.abs(lane));
  let y = sample(d, 1) + lane * bank + 0.024 * lane * lane
    + shoulder * (.28*Math.sin(d*.42+lane) + .19*Math.sin(d*.77))
    + .055*Math.sin(d*.68 + lane);
  for (const lip of JUMPS) {
    const r = d - lip;
    if (r > -10 && r < 4) {
      const strength = lip === 990 ? smooth(0, -2, lane) : 1;
      y += strength * 1.25 * (r <= 0 ? ((r + 10) / 10) ** 2 : 1 - r / 4);
    }
  }
  return y;
}
export function point(d: number, lane = 0, lift = 0): Vec3 {
  const a = direction(d);
  return [sample(d, 0) + lane * Math.cos(a), surface(d, lane) + lift, sample(d, 2) + lane * Math.sin(a)];
}
export const DROP = Math.round(surface(0, 0) - surface(LENGTH, 0));
export const timeLabel = (seconds: number) => {
  const ms = Math.round(seconds * 1000);
  return Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(3).padStart(6, '0');
};
