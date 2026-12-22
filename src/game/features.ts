import { LINES, LINKS, offset, type Rail } from './jumps';
export { offset };

export const HALF_RAIL = 9;
export const RAILS: Rail[] = [
  { x: 2355.09, z: -7279, yaw: 3.118, kind: 'rail' },
  { x: 2286, z: -7001, yaw: -2.617, kind: 'log' },
  { x: 1931, z: -6387, yaw: 3.001, kind: 'log' },
  { x: 1906, z: -6293, yaw: 3.001, kind: 'log' },
  ...LINES.map(l => ({ ...l.point(85, 18), yaw: l.yaw, kind: 'rail' as const })),
  ...LINKS,
];

// Stagger the stands around a clear central run-in and two outside lines.
const furi = RAILS.filter(r => r.kind === 'log' && !LINKS.includes(r)).flatMap(r =>
  Array.from({ length: 28 }, (_, i) => {
    const t = i * 2.4 + r.x;
    const d = (i%14 - 6.5)*5 + Math.sin(t)*2;
    const side = (i < 14 ? 1 : -1)*(8 + 2*Math.cos(t) + 2*Math.sin(d*.13));
    return { ...offset(r, d, side), height: 7 + 3*Math.sin(t*.8) };
  }))
  // Keep the inside of the bend above Furi clear for fast through traffic.
  .filter(t => t.z > -6345 || t.x > 1932);

// Small islands of trees with gaps between them. Leave the centre, the lip
// and the landing clear, with room to weave around either side of the line.
export const GLADE = furi.concat(LINKS.filter(r => r.kind === 'log').flatMap(r => {
  const trees = [];
  for (let i = 0; i < 18; i++) {
    const outer = i >= 9, side = i%2 ? 1 : -1;
    const d = -29 + (i%9)*16 + Math.sin(r.x+i)*4;
    const lateral = side*(outer ? 28 + 6*Math.sin(r.x+i) : 10 + 2*Math.cos(r.z+i));
    for (let j = 0; j < 5; j++) {
      const a = r.x + i*4 + j*2.4, radius = Math.sqrt(j)*2.4;
      const spot = offset(r, d + Math.sin(a)*radius, lateral + side*radius*(.6 + Math.cos(a)));
      trees.push({ ...spot, height: 7 + Math.sin(a*1.7)*3 + (j === 0 ? 3 : 0) });
    }
  }
  return trees;
}));
