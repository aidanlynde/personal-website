// Small signs of life, by season.
//   winter: snow falling around the camera; skiers carving S-turns down the slopes beside the trail, each
//           leaving a pencil-thin track that fades out behind them
//   summer: paragliders circling over the valley
// Everything prints in the same inks as the rest of the scene.
import * as THREE from 'three';
import type { Route, Vec3 } from './data';
import type { Terrain } from './terrain';
import * as S from './shaders';

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

type Path = { pts: Vec3[]; len: number; speed: number; t0: number };

const mat = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...extra });

export class Life {
  private disposables: { dispose(): void }[] = [];
  private snowMat: THREE.ShaderMaterial;
  private spriteMat: THREE.ShaderMaterial;
  private sprites: THREE.Mesh;
  /** drawn by the world straight onto the finished print */
  snowScene = new THREE.Scene();
  private aPos: THREE.InstancedBufferAttribute;
  private aFlip: THREE.InstancedBufferAttribute;
  private skiers: Path[] = [];
  private tracks: { line: THREE.Line; mat: THREE.ShaderMaterial }[] = [];
  private gliders: { c: Vec3; r: number; w: number; ph: number }[] = [];

  /** views: where the camera stops to let you read (position and look direction); skiers are placed in front of
   *  each, so there's always someone on the slope while a card is up. */
  constructor(scene: THREE.Scene, private route: Route, private terrain: Terrain, tier: 'high' | 'low', views: { pos: Vec3; dir: Vec3 }[]) {
    // ---- snowfall: a box of flakes that wraps around the camera
    const N = tier === 'high' ? 2600 : 1200;
    const sp = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) sp[i] = hash(i + 0.5);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snowMat = mat(S.SNOW_VERT, S.SNOW_FRAG, { uTime: { value: 0 }, uWinter: { value: 0 }, uPx: { value: 1 } },
      { depthWrite: false, depthTest: false, transparent: true });
    const snow = new THREE.Points(sg, this.snowMat);
    snow.frustumCulled = false;
    this.snowScene.add(snow);
    this.disposables.push(sg, this.snowMat);

    // ---- skiers and their tracks
    const surf = (x: number, z: number) => {
      const t = terrain.tiles.far, m = terrain.meshes.far;
      const h = terrain.heightAt(x, z);
      return m && x > t.info.minX && x < t.info.maxX && z > t.info.minZ && z < t.info.maxZ ? Math.max(h, terrain.meshHeight('far', x, z)) : h;
    };
    const grad = (x: number, z: number) => {
      const e = 6;
      return [(terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z)) / (2 * e), (terrain.heightAt(x, z + e) - terrain.heightAt(x, z - e)) / (2 * e)];
    };
    const starts: [number, number][] = [];
    views.forEach((v) => {
      const f = Math.hypot(v.dir[0], v.dir[2]) || 1, fx = v.dir[0] / f, fz = v.dir[2] / f;
      for (const [d, lat] of [[190, -0.32], [320, 0.26], [260, 0.02]] as [number, number][]) {
        // a point on the slope ahead, then up the fall line so the run comes down into view
        let x = v.pos[0] + fx * d - fz * d * lat, z = v.pos[2] + fz * d + fx * d * lat;
        for (let i = 0; i < 40; i++) { const [gx, gz] = grad(x, z), l = Math.hypot(gx, gz); if (l < 0.05) break; x += (gx / l) * 4; z += (gz / l) * 4; }
        starts.push([x, z]);
      }
    });
    starts.forEach(([sx, sz], k) => {
      let x = sx, z = sz;
      const pts: Vec3[] = [];
      let ph = hash(k * 9.3) * Math.PI * 2;
      for (let i = 0; i < 200; i++) {
        const [gx, gz] = grad(x, z), sl = Math.hypot(gx, gz);
        if ((sl < 0.06 && i > 20) || sl > 1.1) break;
        const a = Math.atan2(-gz, -gx) + Math.sin(ph) * 0.95;
        x += Math.cos(a) * 3; z += Math.sin(a) * 3;
        ph += (3 / 16) * Math.PI;
        pts.push([x, surf(x, z) + 0.5, z]);
      }
      if (pts.length < 50) return;
      this.skiers.push({ pts, len: pts.length * 3, speed: 11 + hash(k * 2.3) * 6, t0: hash(k * 4.4) * 100 });
      const pos = new Float32Array(pts.length * 3), at = new Float32Array(pts.length);
      pts.forEach((v, i) => { pos.set(v, i * 3); at[i] = i / (pts.length - 1); });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aT', new THREE.BufferAttribute(at, 1));
      const m = mat(S.TRACK_VERT, S.TRACK_FRAG, { uHead: { value: 0 }, uWinter: { value: 0 }, uClip: { value: 0 } });
      const line = new THREE.Line(g, m);
      line.frustumCulled = false; line.renderOrder = 4;
      scene.add(line);
      this.tracks.push({ line, mat: m });
      this.disposables.push(g, m);
    });

    // ---- paragliders over the valley, circling in thermals
    const gl: [number, number][] = [[2600, -3200], [1700, -2600], [2300, -4700], [1500, -3900]];
    gl.forEach(([x, z], k) => {
      this.gliders.push({ c: [x, terrain.heightAt(x, z) + 320 + k * 90, z], r: 90 + k * 25, w: (k % 2 ? -1 : 1) * (0.07 + k * 0.012), ph: k * 1.7 });
    });

    // ---- one instanced billboard set for skiers (kind 0) and gliders (kind 1)
    const count = this.skiers.length + this.gliders.length;
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.translate(0, 0.5, 0);
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = quad.index;
    ig.setAttribute('position', quad.getAttribute('position'));
    ig.setAttribute('uv', quad.getAttribute('uv'));
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.aFlip = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    const kind = new Float32Array(count);
    for (let i = this.skiers.length; i < count; i++) kind[i] = 1;
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aFlip.setUsage(THREE.DynamicDrawUsage);
    ig.setAttribute('aPos', this.aPos);
    ig.setAttribute('aFlip', this.aFlip);
    ig.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 1));
    ig.instanceCount = count;
    this.spriteMat = mat(S.LIFE_VERT, S.LIFE_FRAG, {
      uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uWinter: { value: 0 }, uClip: { value: 0 },
    });
    this.sprites = new THREE.Mesh(ig, this.spriteMat);
    this.sprites.frustumCulled = false; this.sprites.renderOrder = 5;
    scene.add(this.sprites);
    this.disposables.push(quad, ig, this.spriteMat);
  }

  /** Per frame: season (0 summer .. 1 winter), time, and the camera basis for billboards. */
  /** materials that must drop out of the lake's reflection pass */
  get clipMats() { return [this.spriteMat, ...this.tracks.map((t) => t.mat)]; }

  update(time: number, winter: number, dpr: number, right: Vec3, up: Vec3) {
    this.snowMat.uniforms.uTime.value = time;
    this.snowMat.uniforms.uWinter.value = winter;
    this.snowMat.uniforms.uPx.value = dpr;
    this.spriteMat.uniforms.uWinter.value = winter;
    this.spriteMat.uniforms.uRight.value.set(...right);
    this.spriteMat.uniforms.uUp.value.set(...up);
    const P = this.aPos.array as Float32Array, F = this.aFlip.array as Float32Array;
    this.skiers.forEach((s, i) => {
      // ride the path, rest a beat at the bottom, start again at the top
      const cycle = s.len / s.speed + 6, t = ((time + s.t0) % cycle) * s.speed;
      const f = Math.min(s.pts.length - 1.001, t / 3), j = Math.floor(f), u = f - j;
      const a = s.pts[j], b = s.pts[j + 1];
      P[i * 3] = a[0] + (b[0] - a[0]) * u; P[i * 3 + 1] = a[1] + (b[1] - a[1]) * u - 0.4; P[i * 3 + 2] = a[2] + (b[2] - a[2]) * u;
      const dx = b[0] - a[0], dz = b[2] - a[2];
      F[i] = dx * right[0] + dz * right[2] < 0 ? -1 : 1;
      const tm = this.tracks[i].mat.uniforms;
      tm.uHead.value = f / (s.pts.length - 1);
      tm.uWinter.value = winter;
      // tucked away (under the snow, so to speak) out of season
      if (winter < 0.5) P[i * 3 + 1] = -1e5;
    });
    const o = this.skiers.length;
    this.gliders.forEach((g, k) => {
      const a = g.ph + time * g.w, i = o + k;
      P[i * 3] = g.c[0] + Math.cos(a) * g.r;
      P[i * 3 + 1] = winter > 0.5 ? -1e5 : g.c[1] + Math.sin(time * 0.13 + k) * 25;
      P[i * 3 + 2] = g.c[2] + Math.sin(a) * g.r;
      F[i] = 1;
    });
    this.aPos.needsUpdate = true;
    this.aFlip.needsUpdate = true;
  }

  /** for tests and tuning: where the skiers and gliders are now */
  info() {
    const P = this.aPos.array as Float32Array;
    return { skiers: this.skiers.length, gliders: this.gliders.length, at: Array.from({ length: P.length / 3 }, (_, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]].map(Math.round)) };
  }

  dispose() { for (const d of this.disposables) d.dispose(); }
}
