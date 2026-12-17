// Camera views for Explore mode: blending two of them along an arc (entering, leaving, quick travel).
import type { CamView, Vec3 } from './types';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Blend two views along an arc: the camera rises by `lift` metres at the middle of the move. */
export function blendViews(a: CamView, b: CamView, k: number, lift = 0): CamView {
  const e = k * k * (3 - 2 * k);
  const pos: Vec3 = [lerp(a.pos[0], b.pos[0], e), lerp(a.pos[1], b.pos[1], e) + lift * Math.sin(Math.PI * e), lerp(a.pos[2], b.pos[2], e)];
  const dir = norm([lerp(a.dir[0], b.dir[0], e), lerp(a.dir[1], b.dir[1], e) - 0.35 * Math.sin(Math.PI * e) * Math.min(1, lift / 300), lerp(a.dir[2], b.dir[2], e)]);
  return { pos, dir, up: [0, 1, 0], fovY: lerp(a.fovY, b.fovY, e), near: Math.min(a.near, b.near), far: Math.max(a.far, b.far) };
}

/** The arc height for a move of `d` metres: a hop, not a slide along the ground. */
export const hopLift = (d: number) => Math.min(900, d * 0.22);

