// The chase camera: springs behind the travel, a little look-ahead, wider with speed, kept above the snow. Wider
// and further back while flying; an establishing shot on the summit before the start; an orbit at the finish.
import type { Course } from './course';
import { clamp, ease, forward, lerp, wrap, type Vec3 } from './math';
import type { Pose } from './sim/run';
import type { View } from './render/world';

export class ChaseCam {
  private pos: Vec3 = [0, 0, 0];
  private look: Vec3 = [0, 0, 0];
  private yaw = 0;
  private fov = 60;
  private started = false;
  private t = 0;
  constructor(private c: Course) {}

  cut() { this.started = false; }

  update(p: Pose, focus: Vec3, dt: number, aspect: number, phase: 'ready' | 'glide' | 'ski' | 'finished'): View {
    this.t += dt;
    const c = this.c, portrait = aspect < 0.9;
    let want: Vec3, look: Vec3, fov: number, tau = 0.25;
    if (phase === 'ready') {
      // behind the bunny on the summit, looking out over the gorge toward the first ring
      const ahead = forward(c.launch.yaw), sway = Math.sin(this.t * 0.2) * 0.6, side = (portrait ? 0 : 2.2) + sway;
      const r = c.rings[0];
      want = [focus[0] - ahead[0] * 7 + ahead[2] * side, focus[1] + 3.4, focus[2] - ahead[2] * 7 - ahead[0] * side];
      const k = portrait ? 0.3 : 0.4;
      look = [lerp(focus[0], r.x, k), lerp(focus[1], r.y, k) - (portrait ? 3 : 1), lerp(focus[2], r.z, k)];
      fov = portrait ? 80 : 60; tau = 0.6;
    } else if (phase === 'finished') {
      const a = this.t * 0.25;
      want = [focus[0] + Math.sin(a) * 6, focus[1] + 2, focus[2] + Math.cos(a) * 6];
      look = [focus[0], focus[1] - 0.2, focus[2]];
      fov = portrait ? 70 : 55; tau = 0.3;
    } else {
      const glide = p.mode === 'glide' || p.mode === 'run';
      // follow the travel direction (not the skis, which swing in a skid or a spin)
      this.yaw += wrap(p.yaw - this.yaw) * ease(dt, glide ? 0.6 : 0.35);
      const f = forward(this.yaw);
      const back = (glide ? 12 : 5.2 + p.speed * 0.06) * (portrait ? 1.25 : 1);
      const up = glide ? 2.8 : 2.2 + p.speed * 0.02;
      want = [focus[0] - f[0] * back, focus[1] + up, focus[2] - f[2] * back];
      const la = glide ? 16 : 4;
      look = [focus[0] + f[0] * la, focus[1] - (glide ? 3 : 0.4), focus[2] + f[2] * la];
      fov = (glide ? 62 : 58 + p.speed * 0.5) + (portrait ? 14 : 0);
      tau = glide ? 0.3 : 0.12;
    }
    if (!this.started) {
      this.pos = [...want] as Vec3; this.look = [...look] as Vec3; this.yaw = p.yaw; this.fov = fov; this.started = true;
    }
    const k = ease(dt, tau);
    for (let i = 0; i < 3; i++) { this.pos[i] = lerp(this.pos[i], want[i], k); this.look[i] = lerp(this.look[i], look[i], ease(dt, tau * 0.6)); }
    // stay above the snow
    const gy = c.groundAt(this.pos[0], this.pos[2]);
    this.pos[1] = Math.max(this.pos[1], gy + 1.1);
    this.fov = lerp(this.fov, clamp(fov, 40, 95), ease(dt, 0.4));
    return { pos: [...this.pos] as Vec3, look: [...this.look] as Vec3, fov: this.fov };
  }
}
