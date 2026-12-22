import { DataTexture, LinearFilter, RedFormat, Vector4 } from 'three';
import type { PlayerState } from './types';

// A rolling patch at 7.5 cm per texel. Shift by whole texels so the grooves
// stay fixed to the mountain even as the terrain swaps levels of detail.
const N = 512, cell = .075;
export class SkiTracks {
  private pixels = new Uint8Array(N * N);
  readonly texture = new DataTexture(this.pixels, N, N, RedFormat);
  readonly rect = new Vector4(0, 0, 1 / (N * cell), 0);
  private last?: { x: number; z: number; rx: number; rz: number; spawn?: number };

  constructor() {
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
  }

  private center(x: number, z: number) {
    const dx = Math.round((x - this.rect.x) / cell) - N/2;
    const dz = Math.round((z - this.rect.y) / cell) - N/2;
    if (Math.max(Math.abs(dx), Math.abs(dz)) < N/5) return;
    const a = this.pixels;
    if (Math.abs(dx) >= N || Math.abs(dz) >= N) a.fill(0);
    else {
      a.copyWithin(Math.max(-dz, 0)*N, Math.max(dz, 0)*N);
      if (dz > 0) a.fill(0, (N-dz)*N);
      else a.fill(0, 0, -dz*N);
      for (let i = 0; i < a.length; i += N) {
        a.copyWithin(i + Math.max(-dx, 0), i + Math.max(dx, 0), i + N - Math.max(-dx, 0));
        if (dx > 0) a.fill(0, i+N-dx, i+N);
        else a.fill(0, i, i-dx);
      }
    }
    this.rect.x += dx * cell;
    this.rect.y += dz * cell;
  }

  private cut(x: number, z: number, width: number, depth: number) {
    const u = (x-this.rect.x)/cell - .5, v = (z-this.rect.y)/cell - .5;
    for (let j = Math.ceil(v-width); j <= v+width; j++) {
      for (let i = Math.ceil(u-width); i <= u+width; i++) {
        const strength = 1 - ((u-i)**2 + (v-j)**2)/(width*width);
        const idx = j*N+i;
        if (strength > 0) this.pixels[idx] = Math.max(this.pixels[idx], strength*depth);
      }
    }
  }

  update(s: PlayerState | null, soft: number) {
    if (!s || s.activity !== 'ski' || !s.grounded || s.pose.grind || s.pose.crash || s.speed < .25) {
      this.last = undefined;
      return;
    }
    const [x,,z] = s.pos, { steer, brake } = s.pose;
    const rx = Math.cos(s.yaw)*.16, rz = Math.sin(s.yaw)*.16;
    const p = this.last;
    this.last = { x, z, rx, rz, spawn: s.spawns };
    if (!p || p.spawn !== s.spawns) return;
    const distance = Math.hypot(x-p.x,z-p.z);
    if (!distance || distance > 6) return;
    this.center(x,z);
    const steps = Math.ceil(distance/(cell*.6));
    for (const side of [-1,1]) {
      const load = Math.max(0, -side*steer);
      const width = 1.4 + load*.55 + soft*.28 + brake*2.6;
      const depth = Math.min(255, 205 + 50*load + 25*soft + 45*brake);
      for (let i = 0; i <= steps; i++) {
        const t = i/steps;
        this.cut(p.x + side*p.rx + t*(x-p.x + side*(rx-p.rx)),
          p.z + side*p.rz + t*(z-p.z + side*(rz-p.rz)), width, depth);
      }
    }
    this.rect.w = 1;
    this.texture.needsUpdate = true;
  }

  clear() {
    this.last = undefined;
    if (this.rect.w) this.pixels.fill(0);
    this.rect.w = 0;
  }
}
