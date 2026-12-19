// Explore mode's map layer in the world: pistes (winter) and bike trails (summer) as ink ribbons draped on the
// ground, cables for lifts the journey does not draw, lift-station signs, windsocks at the takeoffs and landings, and
// a flag with a beacon over every checkpoint. All of it lives in one group under world.gameLayer; Game shows it only
// outside tour mode. Ribbons are cut into 512 m chunks and re-draped a few at a time around the player, so they
// follow the play terrain as its finer chunks stream in.
import { PADS, PARK } from '../jumps';
import * as THREE from 'three';
import type { Osm } from '../../journey/osm';
import type { Checkpoint, GameData, Lift, Obstacles, Season, Vec3 } from '../types';
import { forward, rightOf } from '../types';
import { SHORE } from '../lakeshore';
import * as S from './shaders';

type HeightFn = (x: number, z: number) => number;

const CHUNK = 512;
const STEP = 6; // longest ribbon segment, so the drape follows the 4 m play terrain

/** piste and bike difficulty to a ribbon style (see RIBBON_FRAG) */
function styleOf(kind: string, diff?: string) {
  if (kind === 'piste') return diff === 'intermediate' ? 1 : diff === 'advanced' || diff === 'expert' ? 2 : diff === 'freeride' ? 3 : 0;
  return Number(diff ?? 0) >= 2 ? 5 : 4;
}

// ------------------------------------------------------------------------------------------------ ribbons
type Chunk = {
  mesh: THREE.Mesh; n: number; cx: number; cz: number;
  /** per segment: ax, az, bx, bz, lift a, lift b (or absolute y a, b) */
  seg: Float32Array;
  pos: THREE.BufferAttribute; other: THREE.BufferAttribute;
};

class Ribbons {
  readonly group = new THREE.Group();
  private chunks: Chunk[] = [];
  private queue: number[] = [];
  private queuedAt: [number, number] = [Infinity, Infinity];
  private segs = new Map<string, number[]>();
  private styles = new Map<string, number[]>();

  /** absolute: the y values are heights (cables), not lifts off the ground */
  constructor(private mat: THREE.ShaderMaterial, private absolute = false) {}

  /** a polyline [x, y, z] (y: height above the ground, or absolute), densified into short segments */
  add(pts: Vec3[], style: number) {
    let dash = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(L / STEP));
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const ax = a[0] + (b[0] - a[0]) * t0, az = a[2] + (b[2] - a[2]) * t0, bx = a[0] + (b[0] - a[0]) * t1, bz = a[2] + (b[2] - a[2]) * t1;
        const key = `${Math.floor((ax + bx) / 2 / CHUNK)},${Math.floor((az + bz) / 2 / CHUNK)}`;
        let s = this.segs.get(key), st = this.styles.get(key);
        if (!s || !st) { this.segs.set(key, (s = [])); this.styles.set(key, (st = [])); }
        s.push(ax, az, bx, bz, a[1] + (b[1] - a[1]) * t0, a[1] + (b[1] - a[1]) * t1, dash + L * t0, dash + L * t1);
        st.push(style);
      }
      dash += L;
    }
  }

  /** build the chunk meshes (after all add() calls) and drape them once */
  build(ground: HeightFn) {
    for (const [key, s] of this.segs) {
      const st = this.styles.get(key)!, n = st.length;
      const seg = new Float32Array(n * 6), side = new Float32Array(n * 4), dash = new Float32Array(n * 4), style = new Float32Array(n * 4);
      const idx = new Uint32Array(n * 6);
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 6; k++) seg[i * 6 + k] = s[i * 8 + k];
        side.set([-1, 1, 1, -1], i * 4);
        dash.set([s[i * 8 + 6], s[i * 8 + 6], s[i * 8 + 7], s[i * 8 + 7]], i * 4);
        style.fill(st[i], i * 4, i * 4 + 4);
        const v = i * 4;
        idx.set([v, v + 1, v + 3, v, v + 3, v + 2], i * 6);
      }
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(n * 12), 3), other = new THREE.BufferAttribute(new Float32Array(n * 12), 3);
      g.setAttribute('position', pos); g.setAttribute('aOther', other);
      g.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); g.setAttribute('aDash', new THREE.BufferAttribute(dash, 1));
      g.setAttribute('aStyle', new THREE.BufferAttribute(style, 1));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const mesh = new THREE.Mesh(g, this.mat);
      mesh.renderOrder = 7;
      mesh.onBeforeRender = setScreenUniforms;
      const [cx, cz] = key.split(',').map((v) => (Number(v) + 0.5) * CHUNK);
      const c: Chunk = { mesh, n, cx, cz, seg, pos, other };
      this.drape(c, ground);
      this.chunks.push(c);
      this.group.add(mesh);
    }
    this.segs.clear(); this.styles.clear();
  }

  private drape(c: Chunk, ground: HeightFn) {
    const P = c.pos.array as Float32Array, O = c.other.array as Float32Array, s = c.seg;
    for (let i = 0; i < c.n; i++) {
      const ax = s[i * 6], az = s[i * 6 + 1], bx = s[i * 6 + 2], bz = s[i * 6 + 3];
      const ya = this.absolute ? s[i * 6 + 4] : ground(ax, az) + s[i * 6 + 4], yb = this.absolute ? s[i * 6 + 5] : ground(bx, bz) + s[i * 6 + 5];
      const o = i * 12;
      P[o] = ax; P[o + 1] = ya; P[o + 2] = az; P[o + 3] = ax; P[o + 4] = ya; P[o + 5] = az;
      P[o + 6] = bx; P[o + 7] = yb; P[o + 8] = bz; P[o + 9] = bx; P[o + 10] = yb; P[o + 11] = bz;
      O[o] = bx; O[o + 1] = yb; O[o + 2] = bz; O[o + 3] = bx; O[o + 4] = yb; O[o + 5] = bz;
      O[o + 6] = ax; O[o + 7] = ya; O[o + 8] = az; O[o + 9] = ax; O[o + 10] = ya; O[o + 11] = az;
    }
    c.pos.needsUpdate = true; c.other.needsUpdate = true;
    c.mesh.geometry.computeBoundingSphere();
  }

  /** re-drape the chunks near (x, z), nearest first, `budget` segments per call */
  refresh(ground: HeightFn, x: number, z: number, budget: number) {
    if (this.absolute || !this.chunks.length) return;
    if (!this.queue.length || Math.hypot(x - this.queuedAt[0], z - this.queuedAt[1]) > 300) {
      this.queuedAt = [x, z];
      this.queue = this.chunks.map((c, i) => [i, Math.hypot(c.cx - x, c.cz - z)] as const).filter((e) => e[1] < 1800).sort((a, b) => a[1] - b[1]).map((e) => e[0]);
    }
    let used = 0;
    while (this.queue.length && used < budget) {
      const c = this.chunks[this.queue.shift()!];
      this.drape(c, ground);
      used += c.n;
    }
  }

  dispose() { for (const c of this.chunks) c.mesh.geometry.dispose(); }
}

// every ribbon / beacon material reads the size of whatever it is drawn into (the plates, or the half-size reflection)
const size = new THREE.Vector2();
function setScreenUniforms(this: THREE.Object3D, r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, _g: THREE.BufferGeometry, m: THREE.Material) {
  const u = (m as THREE.ShaderMaterial).uniforms, rt = r.getRenderTarget();
  if (rt) size.set(rt.width, rt.height); else r.getDrawingBufferSize(size);
  u.uRes.value.copy(size);
  u.uPx.value = r.getPixelRatio() * (rt ? rt.width / Math.max(1, r.domElement.width) : 1);
}

// ------------------------------------------------------------------------------------------------ marker shapes
/** non-indexed merge of parts, each tagged with its paint (aPart) */
function merge(parts: [THREE.BufferGeometry, number][]) {
  const pos: number[] = [], nrm: number[] = [], part: number[] = [];
  for (const [g0, p] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nrm.push(N.getX(i), N.getY(i), N.getZ(i)); part.push(p); }
    g0.dispose(); if (g !== g0) g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return g;
}

const post = (h: number, r = 0.07) => new THREE.CylinderGeometry(r, r * 1.2, h, 6).translate(0, h / 2 - 0.3, 0);

/** a lift sign: a post and a board, facing local +z */
function signShape() {
  return merge([[post(3.2), 0], [new THREE.BoxGeometry(1.5, 0.95, 0.1).translate(0, 3.1, 0), 1]]);
}

/** a windsock on a pole; the sock streams along local +z in three bands */
function sockShape() {
  const parts: [THREE.BufferGeometry, number][] = [[post(5.4, 0.06), 0]];
  const r = (t: number) => 0.34 - 0.2 * t;
  for (let i = 0; i < 3; i++) {
    const L = 0.85, c = new THREE.CylinderGeometry(r(i / 3), r((i + 1) / 3), L, 10, 1, true);
    c.rotateX(Math.PI / 2).translate(0, 4.9, 0.1 + L * (i + 0.5));
    parts.push([c, i % 2 === 0 ? 2 : 3]);
  }
  return merge(parts);
}

/** a checkpoint flag: a tall post with a pennant streaming along local -z */
function flagShape() {
  const f = new THREE.BufferGeometry();
  f.setAttribute('position', new THREE.Float32BufferAttribute([0, 9.6, 0, 0, 7.8, 0, 0, 8.7, -3.2], 3));
  f.computeVertexNormals();
  return merge([[post(9.9, 0.09), 0], [new THREE.SphereGeometry(0.22, 8, 6).translate(0, 9.7, 0), 0], [f, 4]]);
}

type Placed = { x: number; z: number; rot: number; state: [number, number] };

class Markers {
  readonly mesh: THREE.InstancedMesh;
  private state: THREE.InstancedBufferAttribute;
  private o = new THREE.Object3D();
  constructor(geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, readonly items: Placed[], private deckScale = 0) {
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, items.length) * 2), 2);
    geo.setAttribute('aState', this.state);
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
    this.mesh.count = items.length;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    items.forEach((it, i) => this.state.setXY(i, it.state[0], it.state[1]));
  }
  drape(ground: HeightFn) {
    this.items.forEach((it, i) => {
      this.o.position.set(it.x, ground(it.x, it.z), it.z); this.o.rotation.set(0, it.rot, 0); this.o.updateMatrix();
      if (this.deckScale) {
        // Fit the deck to the hillside without tilting the two vertical poles.
        const m = this.o.matrix.elements;
        this.o.matrix.scale(this.o.scale.set(this.deckScale, 1, this.deckScale));
        this.o.scale.setScalar(1);
        const sample = (x: number, z: number) => ground(it.x + m[0]*x + m[8]*z, it.z + m[2]*x + m[10]*z);
        m[1] = (sample(3, 1.5) - sample(-3, 1.5)) / 6;
        m[9] = (sample(0, 3) - m[13]) / 3;
        for (let x = -3; x <= 3; x += 1.5) for (let z = 0; z <= 3; z += 1.5) {
          m[13] = Math.max(m[13], sample(x, z) - m[1]*x - m[9]*z);
        }
      }
      this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  setState(i: number, a: number, b: number) { this.state.setXY(i, a, b); this.state.needsUpdate = true; }
  dispose() { this.mesh.geometry.dispose(); }
}

/** rotation about y that turns local +z toward (dx, dz) */
const rotTo = (dx: number, dz: number) => Math.atan2(dx, dz);

// ------------------------------------------------------------------------------------------------ the layer
export class TrailsLayer {
  readonly object = new THREE.Group();
  private ribbonMat: THREE.ShaderMaterial;
  private markMat: THREE.ShaderMaterial;
  private beaconMat: THREE.ShaderMaterial;
  private pistes: Ribbons;
  private bikes: Ribbons;
  private cables: Ribbons;
  private threads: Ribbons;
  private markers: Markers[] = [];
  private flags: Markers | null = null;
  private beacons: THREE.Points | null = null;
  private cps: Checkpoint[] = [];
  private found = '';
  private built = false;
  private redrapeT = 0;

  constructor(sun: THREE.Vector3) {
    const blend = { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, depthWrite: false };
    this.ribbonMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: S.RIBBON_VERT, fragmentShader: S.RIBBON_FRAG, side: THREE.DoubleSide, ...blend,
      uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 }, uFade: { value: 1 } },
    });
    this.markMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: S.MARK_VERT, fragmentShader: S.MARK_FRAG, side: THREE.DoubleSide,
      uniforms: { uSun: { value: sun }, uWinter: { value: 0 }, uTime: { value: 0 } },
    });
    this.beaconMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: S.BEACON_VERT, fragmentShader: S.BEACON_FRAG, ...blend,
      uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 }, uFade: { value: 1 } },
    });
    this.pistes = new Ribbons(this.ribbonMat);
    this.bikes = new Ribbons(this.ribbonMat);
    this.cables = new Ribbons(this.ribbonMat, true);
    this.threads = new Ribbons(this.ribbonMat);
    this.object.add(this.pistes.group, this.bikes.group, this.cables.group, this.threads.group);
    this.object.visible = false;
  }

  /**
   * Everything from game.json and the checkpoints. ground: the height the player walks on; obstacles (optional)
   * nudges signs and flags out of buildings; osm: the journey's own lifts, whose cables it already draws.
   */
  build(data: GameData, checkpoints: Checkpoint[], ground: HeightFn, obstacles: Obstacles | null, osm: Osm | null) {
    if (this.built) return;
    this.built = true;
    for (const t of data.trails) {
      if (t.kind !== 'piste' && t.kind !== 'bike') continue;
      const lift = t.kind === 'piste' ? 0.6 : 0.35;
      (t.kind === 'piste' ? this.pistes : this.bikes).add(t.line.map((p) => [p[0], lift, p[2]]), styleOf(t.kind, t.difficulty));
    }
    // cables for the lifts the journey does not draw (outside its OSM box, the drag lifts, the magic carpets)
    const drawn = (l: Lift) => !!osm?.lifts.some((o) => {
      const a = o.line[0], b = o.line[o.line.length - 1], p = l.bottom.pos, q = l.top.pos;
      const near = (u: Vec3, v: Vec3) => Math.hypot(u[0] - v[0], u[2] - v[2]) < 30;
      return (near(a, p) && near(b, q)) || (near(a, q) && near(b, p));
    });
    for (const l of data.lifts) {
      if (l.type === 'rack_railway' || l.tunnel || !l.seasons.length || drawn(l)) continue; // no cable for dismantled ones
      const up = l.type === 't-bar' || l.type === 'drag_lift' ? (l.osmType === 'magic_carpet' ? 0.6 : 5) : l.type === 'funicular' ? 0.5 : 0;
      this.cables.add(l.line.map((p) => [p[0], p[1] + up, p[2]]), 6);
    }
    const fix = (x: number, z: number, r: number): [number, number] => { const o = obstacles?.resolve(x, z, r); return o ? [o.x, o.z] : [x, z]; };

    // lift signs, one per station (several lifts share most of them); ink while something there runs this season
    const signs: (Placed & { n: number })[] = [];
    for (const l of data.lifts) {
      if (!l.seasons.length) continue;
      const L = l.line, n = L.length;
      const ends: [Vec3, Vec3][] = [[l.bottom.pos, [L[0][0] - L[1][0], 0, L[0][2] - L[1][2]]], [l.top.pos, [L[n - 1][0] - L[n - 2][0], 0, L[n - 1][2] - L[n - 2][2]]]];
      for (const [p, d] of ends) {
        const dl = Math.hypot(d[0], d[2]) || 1, ux = d[0] / dl, uz = d[2] / dl;
        // out past the station, beside the line, facing back along it
        const [x, z] = fix(p[0] + ux * 9 - uz * 5, p[2] + uz * 9 + ux * 5, 1.2);
        const s = signs.find((q) => Math.hypot(q.x - x, q.z - z) < 25);
        const st: [number, number] = [l.seasons.includes('summer') ? 1 : 0, l.seasons.includes('winter') ? 1 : 0];
        if (s) { s.state = [Math.max(s.state[0], st[0]), Math.max(s.state[1], st[1])]; continue; }
        signs.push({ x, z, rot: rotTo(-ux, -uz), state: st, n: 1 });
      }
    }
    // windsocks: beside each launch, streaming uphill (the valley breeze comes up the slope into the pilot's face);
    // on the landing meadows they point up the valley toward the Matterhorn
    const socks: Placed[] = [];
    for (const t of data.takeoffs) {
      const r = rightOf(t.yaw), f = forward(t.yaw);
      socks.push({ x: t.pos[0] + r[0] * 7, z: t.pos[2] + r[2] * 7, rot: rotTo(-f[0], -f[2]), state: [1, 1] });
    }
    const peak = data.takeoffs.find((t) => !t.real)?.pos ?? [2490, 0, -11560];
    for (const l of data.landings) socks.push({ x: l.pos[0] + 12, z: l.pos[2], rot: rotTo(peak[0] - l.pos[0], peak[2] - l.pos[2]), state: [1, 1] });
    // checkpoints: a flag on the spot (moved out of a building: the church square's point is in the church)
    this.cps = checkpoints;
    // Keep the post off the sightline from the spawn through the landmark.
    const flags: Placed[] = checkpoints.map(c => {
      const offset = c.id === 'summit' ? 4 : 8;
      const [x, z] = fix(c.pos[0] + Math.cos(c.spawn.yaw) * offset, c.pos[2] + Math.sin(c.spawn.yaw) * offset, 2.5);
      return { x, z, rot: rotTo(c.spawn.pos[0] - x, c.spawn.pos[2] - z), state: [0, 0] };
    });
    const beaconPos: number[] = [];
    for (const f of flags) {
      this.threads.add([[f.x, 9.8, f.z], [f.x, 44, f.z]], 6);
      beaconPos.push(f.x, 0, f.z);
    }
    for (const r of [this.pistes, this.bikes, this.cables, this.threads]) r.build(ground);

    this.markers = [new Markers(signShape(), this.markMat, signs), new Markers(sockShape(), this.markMat, socks)];
    // A short walk with low, banded posts. The last flag is scenery, excluded
    // from checkpoint discovery and the high beacons.
    const waymark = merge([[post(1.55), 0], [new THREE.CylinderGeometry(.11, .11, .3, 6).translate(0, 1.2, 0), 2]]);
    this.markers.push(new Markers(waymark, this.markMat, [
      { x: 11, z: -9, rot: 0, state: [1, 1] },
      { x: 21, z: -27, rot: 0, state: [1, 1] },
      { x: 29, z: -48, rot: 0, state: [1, 1] },
    ]));
    const pad: [THREE.BufferGeometry, number][] = [
      [new THREE.BoxGeometry(6, .6, 3).translate(0, -.18, 1.5), 0],
    ];
    for (const side of [-1, 1]) {
      pad.push([post(1.6).translate(side * 3, 0, 0), 0],
        [new THREE.BoxGeometry(.35, .6, .15).translate(side * 3, 1.4, 0), 2]);
      for (const z of [1, 2.1]) pad.push([new THREE.BoxGeometry(2.4, .04, .3).rotateY(-side * .32).translate(side * 1.1, .14, z), 5]);
    }
    this.markers.push(new Markers(merge(pad), this.markMat, PADS.map(({ x, z, yaw }) => ({ x, z, rot: -yaw, state: [1, 1] })), 1));
    // Taller split pennants make the next takeoff readable over a convex slope.
    // Big-air decks get two bands. Share one instanced mesh per paint pattern.
    for (const big of [false, true]) {
      const parts: [THREE.BufferGeometry, number][] = [
        [new THREE.BoxGeometry(6, .85, 3).translate(0, -.3, 1.5), 0],
      ];
      for (const side of [-1, 1]) {
        parts.push([post(4, .065).translate(side * 3, 0, 0), 0],
          [new THREE.BoxGeometry(.65, 2.2, .09).translate(side * 3.3, 2.65, 0), 1]);
        for (const y of big ? [2.45, 3.05] : [2.75]) {
          parts.push([new THREE.BoxGeometry(.68, .25, .12).translate(side * 3.3, y, 0), 5]);
        }
        for (const z of [.8, 2]) {
          parts.push([new THREE.BoxGeometry(2.6, .04, .4).rotateY(-side * .36).translate(side * 1.2, .15, z), 5]);
        }
      }
      this.markers.push(new Markers(merge(parts), this.markMat, PARK.filter(j => (j.pop >= 7.5) === big)
        .map(({ x, z, yaw }) => ({ x, z, rot: -yaw, state: [1, 1] })), 1.5));
    }
    flags.push({ x: SHORE.x, z: SHORE.z, rot: -1.2, state: [0, 0] });
    this.flags = new Markers(flagShape(), this.markMat, flags);
    this.markers.push(this.flags);
    for (const m of this.markers) { m.drape(ground); this.object.add(m.mesh); }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(beaconPos, 3));
    bg.setAttribute('aFound', new THREE.Float32BufferAttribute(new Float32Array(checkpoints.length), 1));
    this.beacons = new THREE.Points(bg, this.beaconMat);
    this.beacons.frustumCulled = false;
    this.beacons.renderOrder = 8;
    this.beacons.onBeforeRender = setScreenUniforms;
    this.object.add(this.beacons);
    this.drapeBeacons(ground);
  }

  private drapeBeacons(ground: HeightFn) {
    if (!this.beacons) return;
    const P = this.beacons.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < P.count; i++) P.setY(i, ground(P.getX(i), P.getZ(i)) + 46);
    P.needsUpdate = true;
  }

  /**
   * Per frame. visible: outside tour mode; fade 0..1 with the camera hand-over; (x, z): the player, for re-draping;
   * discovered: checkpoint ids found so far (their flags and beacons turn to outlines).
   */
  update(dt: number, time: number, season: Season, visible: boolean, fade: number, x: number, z: number, ground: HeightFn, discovered: string[]) {
    this.object.visible = visible && this.built;
    if (!this.object.visible) return;
    const winter = season === 'winter';
    this.pistes.group.visible = winter;
    this.bikes.group.visible = !winter;
    this.ribbonMat.uniforms.uFade.value = fade;
    this.beaconMat.uniforms.uFade.value = fade;
    this.markMat.uniforms.uWinter.value = winter ? 1 : 0;
    this.markMat.uniforms.uTime.value = time;
    // follow the ground as finer terrain streams in: a few chunks a frame near the player, markers every second
    (winter ? this.pistes : this.bikes).refresh(ground, x, z, 1500);
    this.threads.refresh(ground, x, z, 200);
    this.redrapeT += dt;
    if (this.redrapeT > 1) { this.redrapeT = 0; for (const m of this.markers) m.drape(ground); this.drapeBeacons(ground); }
    const key = discovered.join(',');
    if (key !== this.found && this.flags && this.beacons) {
      this.found = key;
      const F = this.beacons.geometry.getAttribute('aFound') as THREE.BufferAttribute;
      this.cps.forEach((c, i) => { const d = discovered.includes(c.id) ? 1 : 0; this.flags!.setState(i, d, d); F.setX(i, d); });
      F.needsUpdate = true;
    }
  }

  dispose() {
    for (const r of [this.pistes, this.bikes, this.cables, this.threads]) r.dispose();
    for (const m of this.markers) m.dispose();
    this.beacons?.geometry.dispose();
    this.ribbonMat.dispose(); this.markMat.dispose(); this.beaconMat.dispose();
  }
}
