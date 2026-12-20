// Winter summit descent, in world metres. Only the HUD and tests use these
// points. Movement stays independent of the suggested route.
export const HORNLI = [
  [2075,-8873], [1981,-8153], [2130,-8000], [2320,-7830], [2370,-7730],
  [2331,-7512], [2340,-7132], [2108,-6731], [1905,-6434], [1940,-6186],
  [2047,-5957], [1997,-5751], [1896,-5548], [1875,-5480], [1832,-5370], [1799,-5290],
  [1810,-5251], [1875,-5236], [1954,-5100], [2075,-5030], [2143,-4846],
  [2111,-4723], [2092,-4690], [2091,-4662], [2092,-4623], [2131,-4515], [2172,-4479], [2242,-4348],
  [2264,-4279], [2312,-4233], [2362,-4179], [2400,-4141], [2426,-4032],
  [2515,-3926], [2565,-3877], [2626,-3781], [2656,-3709], [2656,-3569],
  [2675,-3521], [2682,-3473], [2676,-3333], [2708,-3225], [2760,-3217],
] as const;

export const SUMMIT_YAW = -2.95; // compensate for the prevailing wind

// Project onto the closest segment, then look ahead along the actual bends.
// No checkpoint state to get stuck on if someone cuts across a slope.
export function skiBearing(x: number, z: number, speed: number) {
  let best = Infinity, leg = 0, fraction = 0;
  for (let i = 0; i < HORNLI.length-1; i++) {
    const [a,b] = HORNLI[i], [c,d] = HORNLI[i+1];
    const dx = c-a, dz = d-b;
    const t = Math.max(0, Math.min(1, ((x-a)*dx + (z-b)*dz)/(dx*dx+dz*dz)));
    const distance = (x-a-t*dx)**2 + (z-b-t*dz)**2;
    if (distance < best) { best = distance; leg = i; fraction = t; }
  }
  let ahead = Math.max(24, speed*2.5);
  for (let i = leg; i < HORNLI.length-1; i++) {
    const [a,b] = HORNLI[i], [c,d] = HORNLI[i+1];
    const length = Math.hypot(c-a,d-b);
    const t = fraction + ahead/length;
    if (t <= 1) return Math.atan2(a+(c-a)*t-x, z-b-(d-b)*t);
    ahead -= (1-fraction)*length;
    fraction = 0;
  }
  return Math.atan2(2819-x, z+3208);
}

export function descentLabel(x: number, z: number, yaw: number, speed: number, flying: boolean) {
  if (Math.hypot(x-2819,z+3208) < 85) return 'Zermatt · Projects';
  const ridge = flying && z < -10100;
  const bearing = (flying ? Math.atan2((ridge ? 2242 : 1981)-x,z+(ridge ? 9996 : 8153))
    : skiBearing(x,z,speed)) - yaw;
  const arrow = '↑↗→↘↓↙←↖'[(Math.round(bearing*4/Math.PI)+8)%8];
  const place = ridge ? 'Hörnli ridge' : z < -8250 ? 'Hirli' : z < -7600 ? 'Hörnli piste'
    : z < -5750 ? 'Furi' : z < -5250 ? 'Furi · S brake' : z < -3900 ? 'Blatten'
    : z < -3420 ? 'Zermatt' : 'Zermatt · S brake';
  return arrow + ' ' + place;
}
