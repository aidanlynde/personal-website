// A simple pilot for tests and screenshots: flies at the next ring, then skis at the next gate, tucking on the
// straights. Not good at tricks unless asked.
import { clamp, wrap, yawOf } from './math';
import { emptyInput, type InputState } from './sim/common';
import type { Run } from './sim/run';

export function pilot(run: Run, opts: { tricks?: boolean } = {}): InputState {
  const c = run.course, k = run.k, inp = emptyInput();
  if (run.phase === 'glide') {
    const i = run.ringTaken.findIndex((t, j) => !t && c.rings[j].z < k.pos[2] - 8);
    const r = i >= 0 ? c.rings[i] : { x: c.centre(0), y: c.terrain(c.centre(0), 0), z: 0 };
    const want = Math.atan2(r.x - k.pos[0], k.pos[2] - r.z);
    inp.move[0] = clamp(wrap(want - k.yaw) * 2.5, -1, 1);
    const dz = Math.max(1, k.pos[2] - r.z), slope = (k.pos[1] - r.y) / dz;
    inp.move[1] = slope > 0.09 ? clamp((slope - 0.09) * 12, 0, 1) : 0;
    inp.brake = slope < 0.05 && i >= 0;
  } else {
    const z = k.pos[2];
    const g = c.gates.find((g, j) => !run.gateDone[j] && g.z < z - 2 && g.z > z - 70);
    const kick = c.kickers.find(q => q.z < z && q.z > z - 40);
    const tx = kick ? kick.x : g ? g.x : c.centre(z - 25), tz = kick ? kick.z : g ? g.z : z - 25;
    const want = Math.atan2(tx - k.pos[0], -(tz - z));
    const err = wrap(want - (run.speed > 2 ? yawOf(k.vel) : k.yaw));
    inp.move[0] = k.grounded ? clamp(err * 3, -1, 1) : 0;
    inp.boost = Math.abs(err) < 0.08 && run.speed < 22;
    inp.brake = run.speed > 24;
    if (run.speed < 4) inp.move[1] = 1;
    if (opts.tricks && !k.grounded && k.takeoff && k.air > 0.1 && k.air < 0.2) inp.trick = 'spin';
  }
  return inp;
}
