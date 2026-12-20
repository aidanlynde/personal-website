import type { Lift, Obstacles, Vec3 } from './types';

// Approach from outside the terminal. Scan the apron for space, staying within
// the 30 m boarding radius even at stations shared by multiple lift lines.
export function stationSpawn(lift: Lift, end: 'bottom'|'top', obstacles: Obstacles | null) {
  const [x,,z] = lift[end].pos;
  const [u,,v] = lift.line[end === 'bottom' ? 1 : lift.line.length-2];
  const yaw = Math.atan2(u-x,z-v);
  for (const radius of [18,24,28,12]) for (let i=0;i<24;i++) {
    const angle = yaw + (end === 'top' ? Math.PI : 0) + (i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/12;
    const px = x-Math.sin(angle)*radius, pz = z+Math.cos(angle)*radius;
    if (obstacles?.resolve(px,pz,1.5).hit) continue;
    return { pos: [px,0,pz] as Vec3, yaw: end === 'bottom' ? angle : angle+Math.PI };
  }
  const r = obstacles?.resolve(x,z,1.2);
  return { pos: [r?.x ?? x,0,r?.z ?? z] as Vec3, yaw };
}
