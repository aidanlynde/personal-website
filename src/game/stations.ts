import heights from './cableHeights.json';
import type { Lift, Vec3 } from './types';

type Pad = [number, number, number, number];
// Centre and inward approach yaw. Sampled from 4 m play tiles, excluding
// footprints, trees and water along the lane and behind the chase camera.
const terminals: Record<number,{name:string; bottom:Pad; top:Pad}> = {
  903540909: { name: 'Zermatt → Furi', bottom: [ 2542.144, -905.243, -3802.373, -0.487 ], top: [1738.32,-695.369,-5221.625,5.537] },
  46715051: { name: 'Schwarzsee', bottom: [ 1792.037, -683.753, -5259.963, 0.038 ], top: [ 1858.072, 44.43, -7331.474, -2.026 ] },
  399058541: { name: 'Hirli', bottom: [ 3714.713, -469.971, -7183.533, -1.063 ], top: [1989.716,226.677,-8168.849,5.218] },
  22330670: { name: 'Hohtälli', bottom: [ 116.083, -330.194, -1198.78, -1.465 ], top: [ -2351.604, 733.963, -1436.361, 1.671 ] },
  22337638: { name: 'Trockener Steg', bottom: [ 1740.929, -672.998, -5307.734, -0.783 ], top: [ -613.1, 385.667, -7689, 1.329 ] },
  519981791: { name: 'Glacier Ride', bottom: [ -599.6, 385.266, -7761.4, -1.424 ], top: [ -4023.848, 1298.454, -9233.161, 2.239 ] },
  22341538: { name: 'Furggsattel', bottom: [ -738.4, 371.206, -7833.2, -0.446 ], top: [ -1822.822, 820.249, -10122.703, 3.714 ] },
  903540908: { name: 'Kumme', bottom: [ 2600.25, 117.24, 559.956, -1.912 ], top: [ 804.8, 558.634, 225.7, 1.755 ] },
};

export function mainLifts(raw: Lift[], applyHeights = true): Lift[] {
  return raw.filter(l => terminals[l.id]).map(l => {
    const route = terminals[l.id];
    const line = l.line.map(p => [...p] as Vec3);
    for (const end of ['bottom','top'] as const) {
      const [x,y,z] = route[end];
      const [u,h,v] = l[end].pos;
      // Ease the original cable into the new terminal without a kink.
      for (const p of line) {
        const t = Math.max(0,1-Math.hypot(p[0]-u,p[2]-v)/180);
        const k = t*t*(3-2*t);
        p[0] += (x-u)*k; p[1] += (y-h)*k; p[2] += (z-v)*k;
      }
    }
    const profile = (heights as Record<number,number[]>)[l.id];
    if (applyHeights && profile) line.forEach((p,i) => { p[1] = profile[i]; });
    // Detachable cars roll down to platform height inside the terminal.
    // Keep the surveyed overhead clearance from the first 6 m outwards.
    if (applyHeights && profile) for (const end of ['bottom','top'] as const) {
      const bottom = end === 'bottom';
      const a = line[bottom ? 0 : line.length-1], b = line[bottom ? 1 : line.length-2];
      const t = Math.min(.9, 6/Math.hypot(b[0]-a[0],b[2]-a[2]));
      const guide = a.map((v,i) => v+(b[i]-v)*t) as Vec3;
      line.splice(bottom ? 1 : line.length-1,0,guide);
      a[1] = route[end][1] + (l.type === 'chair_lift' ? 3.05 : l.type === 'cable_car' ? 5.22 : 3.22);
    }
    return {...l, line, name:route.name,
      bottom:{...l.bottom,pos:route.bottom.slice(0,3) as Vec3},
      top:{...l.top,pos:route.top.slice(0,3) as Vec3}};
  });
}

export function stationYaw(lift: Lift, end: 'bottom'|'top') {
  return terminals[lift.id][end][3];
}

export function stationSpawn(lift: Lift, end: 'bottom'|'top') {
  const [x,,z] = lift[end].pos;
  const a = stationYaw(lift,end);
  return { pos: [x-19*Math.sin(a),0,z+19*Math.cos(a)] as Vec3,
    yaw: end === 'bottom' ? a : a-Math.PI };
}
