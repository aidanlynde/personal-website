// The player: a small white snow bunny in a slate puffer jacket and a carrot-orange scarf, built from the same
// faceted parts and inks as the site's skier. A plain scene-graph rig (no skinning): skis, legs bent by the crouch,
// a lean, a trick pivot for spins and flips, ears that stream back with speed and flop in the air. Also the wing
// (the site's canopy, scaled to a bunny) and its lines, and a soft contact shadow.
import * as THREE from 'three';
import { clamp, lerp, smooth, type Vec3 } from '../math';
import type { Pose } from '../sim/run';
import { inkMaterial, K, maxBlend, sharedPalette } from './inks';
import { ball, box, Builder, M, panel, rings, tube } from './mesh';
import { LINE_FRAG, LINE_VERT, SHADOW_FRAG, SHADOW_VERT, WING_FRAG, WING_VERT } from './shaders';

const part = (b: Builder, mat: THREE.Material) => new THREE.Mesh(b.geometry(), mat);
const grp = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); return g; };

// ------------------------------------------------------------------ the wing (ported from the site's gear.ts)
const CELLS = 20, NS = CELLS * 2 + 1;
const LOOP: [number, number][] = [[1, 0], [0.62, 1], [0.3, 1], [0.1, 1], [0, 0], [0.12, -1], [0.45, -1]];
const LP = LOOP.length;
const WING_R = 6.8, C0 = 2.5, TH = 0.74;
type WingState = { open: number; brakeL: number; brakeR: number };
const wtop = (c: number) => 2.6 * Math.sqrt(c) * Math.pow(1 - c, 1.5) * 0.14;
const wbot = (c: number) => 2.6 * Math.sqrt(c) * (1 - c) * (1 - c) * 0.035;
const whash = (j: number) => { const x = Math.sin(j * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };

function wingPoint(j: number, c: number, surf: number, w: WingState, o: THREE.Vector3) {
  const s = -1 + j / CELLS, open = w.open;
  const th = s * TH * (0.5 + 0.5 * open);
  const chord = C0 * Math.sqrt(1 - 0.8 * s * s);
  const mid = j % 2 === 1 ? 1 : 0;
  let h = surf > 0 ? wtop(c) * (1 + 0.28 * mid) : surf < 0 ? -wbot(c) * (1 + 0.5 * mid) : 0;
  h *= chord;
  const brake = s < 0 ? w.brakeL : w.brakeR;
  h -= brake * 0.95 * c * c * (0.35 + 0.65 * Math.abs(s));
  const slack = (1 - open) * (0.35 + 0.65 * whash(j >> 1)) * 0.9;
  const R = WING_R * (0.92 + 0.08 * open) + h - slack;
  return o.set(R * Math.sin(th), R * Math.cos(th), (c - 0.3) * chord - slack * 0.4);
}

class Wing {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private grid = new Float32Array(NS * LP * 3);
  private idx: Uint16Array;
  private v = new THREE.Vector3();
  constructor(sun: THREE.Vector3) {
    const tri: number[] = [], ink: number[] = [];
    const g = (j: number, p: number) => j * LP + (p % LP);
    for (let j = 0; j + 1 < NS; j++) {
      const cell = j >> 1, tip = cell < 4 || cell >= CELLS - 4;
      for (let p = 0; p < LP; p++) {
        const a = g(j, p), b = g(j, p + 1), c = g(j + 1, p), d = g(j + 1, p + 1);
        const k = p >= 4 ? K.UNDER : tip ? (p === 2 ? K.WING : K.UNDER) : p === 2 ? K.STRIPE : K.WING;
        tri.push(a, d, b, a, c, d); ink.push(k, k, k, k, k, k);
      }
    }
    for (const j of [0, NS - 1]) for (let p = 1; p + 1 < LP; p++) { tri.push(g(j, 0), g(j, p), g(j, p + 1)); ink.push(K.WING, K.WING, K.WING); }
    this.idx = Uint16Array.from(tri);
    this.pos = new Float32Array(tri.length * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aInk', new THREE.Float32BufferAttribute(ink, 1));
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: WING_VERT, fragmentShader: WING_FRAG, side: THREE.DoubleSide,
      uniforms: { uSun: { value: sun }, ...sharedPalette },
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
  }
  shape(w: WingState) {
    const G = this.grid, v = this.v;
    for (let j = 0; j < NS; j++) for (let p = 0; p < LP; p++) { wingPoint(j, LOOP[p][0], LOOP[p][1], w, v); v.toArray(G, (j * LP + p) * 3); }
    const P = this.pos, I = this.idx;
    for (let i = 0; i < I.length; i++) { const k = I[i] * 3; P[i * 3] = G[k]; P[i * 3 + 1] = G[k + 1]; P[i * 3 + 2] = G[k + 2]; }
    (this.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
  point(j: number, c: number, w: WingState, o: THREE.Vector3) { return wingPoint(j, c, -1, w, o); }
}

class InkLines {
  readonly mesh: THREE.LineSegments;
  private pos: Float32Array; private ink: Float32Array; private n = 0;
  constructor(private max = 64, blue = 0) {
    this.pos = new Float32Array(max * 6); this.ink = new Float32Array(max * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aInk', new THREE.BufferAttribute(this.ink, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, uniforms: { uBlue: { value: blue } }, ...maxBlend });
    this.mesh = new THREE.LineSegments(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }
  begin() { this.n = 0; }
  seg(a: THREE.Vector3, b: THREE.Vector3, k: number) {
    if (this.n >= this.max) return;
    const i = this.n++;
    a.toArray(this.pos, i * 6); b.toArray(this.pos, i * 6 + 3);
    this.ink[i * 2] = k; this.ink[i * 2 + 1] = k;
  }
  end() {
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.n * 2);
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aInk as THREE.BufferAttribute).needsUpdate = true;
  }
}

// ------------------------------------------------------------------ the bunny
const THIGH = 0.2, SHIN = 0.2, ANKLE = 0.07;

export class Bunny {
  readonly object = new THREE.Group();
  private root = grp();
  private skis = grp();
  private skiL = grp(); private skiR = grp();
  private lean = grp();
  private trick = grp(0, 0.5, 0);
  private hips = grp(0, -0.5, 0);
  private torso = grp();
  private head = grp(0, 0.36, 0);
  private earL = grp(-0.07, 0.13, 0.01); private earR = grp(0.07, 0.13, 0.01);
  private thigh: THREE.Group[] = [grp(), grp()];
  private shin: THREE.Group[] = [grp(), grp()];
  private arm: THREE.Group[] = [grp(), grp()];
  private fore: THREE.Group[] = [grp(), grp()];
  private scarfTail = grp(0, 0.27, 0.1);
  private wingPivot = grp();
  private wing: Wing;
  private lines = new InkLines(48);
  private shadow: THREE.Mesh;
  private shadowK = { value: 0.5 };
  private earFlop = [0, 0];
  private earVel = [0, 0];
  private tumble = new THREE.Euler();
  private time = 0;
  private v = new THREE.Vector3(); private v2 = new THREE.Vector3();

  constructor(sun: THREE.Vector3, private groundAt: (x: number, z: number) => number) {
    const ink = inkMaterial(sun);
    // skis: short and turned up at the tips
    for (const [g, x] of [[this.skiL, -0.11], [this.skiR, 0.11]] as const) {
      const b = new Builder();
      b.add(box(0.075, 0.025, 1.05, K.SKI), M(0, 0.0125, 0.02));
      b.add(box(0.075, 0.02, 0.14, K.SKI), M(0, 0.05, -0.56, -0.6, 0, 0));
      b.add(box(0.09, 0.07, 0.17, K.INK), M(0, 0.05, 0.02)); // binding and boot
      g.add(part(b, ink)); g.position.x = x;
      this.skis.add(g);
    }
    this.root.add(this.skis);
    // legs: thigh and shin in snow trousers, posed by the crouch
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      const tb = new Builder(); tb.add(rings([[0, 0.065, 0.07], [-THIGH, 0.05, 0.055]], 6, K.PANTS));
      const sb = new Builder(); sb.add(rings([[0, 0.05, 0.055], [-SHIN, 0.045, 0.05]], 6, K.PANTS));
      sb.add(ball(0.06, 0.05, 0.08, 6, 3, K.INK), M(0, -SHIN, -0.02));
      this.thigh[i].add(part(tb, ink)); this.shin[i].add(part(sb, ink));
      this.thigh[i].position.set(s * 0.09, 0, 0);
      this.shin[i].position.y = -THIGH;
      this.thigh[i].add(this.shin[i]);
      this.hips.add(this.thigh[i]);
    }
    // body: a round puffer jacket with a paper band, a fluffy tail
    {
      const b = new Builder();
      b.add(ball(0.2, 0.22, 0.18, 9, 5, [K.JACKET, K.JACKET, K.TRIM, K.JACKET, K.JACKET]), M(0, 0.15, 0));
      b.add(ball(0.075, 0.07, 0.07, 7, 3, K.FUR), M(0, 0.06, 0.18));
      this.torso.add(part(b, ink));
      // scarf: a collar and a tail that streams behind
      const sc = new Builder(); sc.add(rings([[0.26, 0.13, 0.12], [0.33, 0.12, 0.11]], 8, K.SCARF));
      this.torso.add(part(sc, ink));
      const tail = new Builder(); tail.add(panel([[-0.04, 0, 0], [0.04, 0, 0], [0.05, -0.05, 0.3], [-0.02, -0.04, 0.3]], K.SCARF));
      this.scarfTail.add(part(tail, ink));
      this.torso.add(this.scarfTail);
    }
    // head: round, white, black eyes, a carrot-pink nose, goggles pushed up on the forehead
    {
      const b = new Builder();
      b.add(ball(0.165, 0.15, 0.155, 9, 5, K.FUR), M(0, 0, 0));
      b.add(ball(0.07, 0.055, 0.05, 7, 3, K.FUR), M(-0.055, -0.045, -0.12));
      b.add(ball(0.07, 0.055, 0.05, 7, 3, K.FUR), M(0.055, -0.045, -0.12));
      b.add(ball(0.025, 0.025, 0.02, 5, 2, K.NOSE), M(0, -0.015, -0.158));
      b.add(ball(0.024, 0.03, 0.015, 5, 3, K.INK), M(-0.065, 0.025, -0.14));
      b.add(ball(0.024, 0.03, 0.015, 5, 3, K.INK), M(0.065, 0.025, -0.14));
      b.add(rings([[0.055, 0.168, 0.16], [0.1, 0.16, 0.152]], 10, K.INK, 0, false), M(0, 0, 0));
      b.add(box(0.22, 0.05, 0.03, K.LENS), M(0, 0.085, -0.15, -0.35, 0, 0));
      this.head.add(part(b, ink));
      for (const [e, s] of [[this.earL, -1], [this.earR, 1]] as const) {
        const eb = new Builder();
        eb.add(ball(0.05, 0.19, 0.03, 7, 5, K.FUR, 0.04, 0.96), M(0, 0.17, 0));
        eb.add(ball(0.03, 0.14, 0.01, 6, 4, K.EAR, 0.08, 0.92), M(0, 0.17, -0.022));
        const mesh = part(eb, ink); mesh.rotation.z = -s * 0.12;
        e.add(mesh);
        this.head.add(e);
      }
      this.torso.add(this.head);
    }
    // arms with paws, and poles
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      const ab = new Builder(); ab.add(rings([[0, 0.055, 0.055], [-0.16, 0.045, 0.045]], 6, K.JACKET));
      const fb = new Builder(); fb.add(rings([[0, 0.045, 0.045], [-0.14, 0.04, 0.04]], 6, K.JACKET));
      fb.add(ball(0.05, 0.05, 0.05, 6, 3, K.FUR), M(0, -0.17, 0));
      fb.add(tube([0, -0.17, 0], [0, -0.17 - 0.72, 0.05], 0.012, K.POLE, 4));
      fb.add(rings([[-0.82, 0.05, 0.05], [-0.8, 0.05, 0.05]], 6, K.POLE), M(0, 0, 0.045));
      this.arm[i].add(part(ab, ink)); this.fore[i].add(part(fb, ink));
      this.arm[i].position.set(s * 0.19, 0.25, 0);
      this.fore[i].position.y = -0.16;
      this.arm[i].add(this.fore[i]);
      this.torso.add(this.arm[i]);
    }
    this.hips.add(this.torso);
    this.trick.add(this.hips);
    this.lean.add(this.trick);
    this.root.add(this.lean);
    this.wing = new Wing(sun);
    this.wingPivot.add(this.wing.mesh);
    this.wingPivot.scale.setScalar(0.72);
    this.root.add(this.wingPivot);
    this.object.add(this.root, this.lines.mesh);
    // contact shadow
    const sg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    sg.setAttribute('aUv', new THREE.Float32BufferAttribute([-1, -1, 1, -1, -1, 1, 1, 1], 2));
    this.shadow = new THREE.Mesh(sg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG, uniforms: { uK: this.shadowK }, ...maxBlend }));
    this.shadow.frustumCulled = false;
    this.object.add(this.shadow);
  }

  update(p: Pose, dt: number) {
    this.time += dt;
    const t = this.time;
    this.root.position.set(...p.pos);
    this.root.rotation.set(0, -p.yaw, 0);
    const glide = p.mode === 'glide', run = p.mode === 'run', ski = p.mode === 'ski', stand = p.mode === 'stand';
    // skis follow the slope; while flying they hang under the seat
    this.skis.visible = true;
    this.skis.rotation.set(ski ? p.pitch : glide ? 0.5 : 0, 0, 0);
    this.skis.position.set(0, glide ? 0.12 : 0, glide ? -0.25 : 0);
    const spread = ski ? 0.11 + 0.03 * p.brake : 0.11;
    this.skiL.position.x = -spread; this.skiR.position.x = spread;
    const plough = ski ? p.brake * 0.25 : 0;
    this.skiL.rotation.y = plough; this.skiR.rotation.y = -plough;

    // lean and pitch (the whole body), a hop while running
    const hop = run ? Math.abs(Math.sin(p.phase)) * 0.18 : stand ? Math.abs(Math.sin(t * 2.2)) * 0.03 : 0;
    this.lean.rotation.set(ski ? p.pitch * 0.6 : glide ? 0.1 : 0, 0, -p.roll, 'YXZ');
    this.lean.position.y = hop;
    // tricks and crashes rotate about the body's middle
    if (p.crash) {
      this.tumble.x += dt * 9; this.tumble.z += dt * 6;
      this.trick.rotation.set(this.tumble.x, 0, this.tumble.z);
    } else {
      this.tumble.set(0, 0, 0);
      this.trick.rotation.set(-p.flip, p.spin, 0, 'YXZ');
    }

    // legs: hip height from the crouch, knees forward, the shins to the boots
    const crouch = glide ? 0.2 : clamp(p.crouch, 0, 1);
    const hipH = glide ? 0.36 : lerp(0.43, 0.27, crouch);
    this.hips.position.set(0, -0.5 + hipH, glide ? 0 : 0.03 * crouch);
    for (let i = 0; i < 2; i++) {
      const reach = clamp(hipH - ANKLE, 0.12, THIGH + SHIN - 0.001);
      const knee = Math.acos(clamp((THIGH ** 2 + SHIN ** 2 - reach ** 2) / (2 * THIGH * SHIN), -1, 1));
      const hipA = Math.acos(clamp((THIGH ** 2 + reach ** 2 - SHIN ** 2) / (2 * THIGH * reach), -1, 1));
      if (glide) {
        // seated in the harness: thighs forward, shins hanging
        this.thigh[i].rotation.set(1.35, 0, 0);
        this.shin[i].rotation.set(-1.0 + Math.sin(t * 1.3 + i) * 0.08, 0, 0);
      } else if (run) {
        const sw = Math.sin(p.phase + i * Math.PI) * 0.7;
        this.thigh[i].rotation.set(hipA + sw, 0, 0);
        this.shin[i].rotation.set(-knee * 0.8 - Math.max(0, -sw) * 0.6, 0, 0);
      } else {
        this.thigh[i].rotation.set(hipA, 0, 0);
        this.shin[i].rotation.set(-(Math.PI - knee), 0, 0);
      }
    }
    // the torso leans forward in a tuck, sits up while flying
    this.torso.rotation.set(glide ? -0.15 : -0.15 - crouch * 0.55, 0, 0);
    this.torso.position.set(0, 0.02, 0);
    this.head.rotation.set(glide ? 0.1 : crouch * 0.5, -p.steer * 0.3, 0);

    // arms: poles back in a tuck, out to the sides in a turn; up on the brake toggles while flying
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      if (glide) {
        const br = p.wing ? (i ? p.wing.brakeR : p.wing.brakeL) : 0;
        this.arm[i].rotation.set(Math.PI - 0.4 - br * 0.9, 0, -s * 0.35);
        this.fore[i].rotation.set(0.3 + br * 0.6, 0, 0);
      } else if (run) {
        this.arm[i].rotation.set(Math.sin(p.phase + i * Math.PI) * 0.8, 0, -s * 0.2);
        this.fore[i].rotation.set(-0.6, 0, 0);
      } else {
        const outside = ski ? Math.max(0, -s * p.steer) : 0;
        const tuck = ski ? clamp((crouch - 0.6) / 0.4, 0, 1) : 0;
        this.arm[i].rotation.set(lerp(0.45, -0.9, tuck) + (p.airborne ? 0.5 : 0), 0, -s * (0.35 + outside * 0.5 + (p.airborne ? 0.6 : 0)));
        this.fore[i].rotation.set(lerp(-0.9, -0.2, tuck), 0, 0);
      }
    }
    this.scarfTail.rotation.set(-0.3 - Math.min(1, p.speed / 18) * 1.1 + Math.sin(t * 9 + p.speed) * 0.12 * smooth(2, 10, p.speed), Math.sin(t * 5) * 0.2, 0);

    // ears: a damped spring, streaming back with speed, flopping in the air and on landings
    const target = glide ? 0.9 : -0.15 + Math.min(1.1, p.speed * 0.05) + (p.airborne ? -0.5 : 0) + (p.crash ? 1.4 : 0);
    for (let i = 0; i < 2; i++) {
      const wob = Math.sin(t * 7 + i * 1.7) * 0.06 * smooth(4, 15, p.speed);
      const k = 60, d = 7;
      this.earVel[i] += ((target + wob) - this.earFlop[i]) * k * dt - this.earVel[i] * d * dt;
      this.earFlop[i] += this.earVel[i] * dt;
    }
    this.earL.rotation.set(this.earFlop[0], 0, -0.18 - (p.airborne ? 0.35 : 0) + p.steer * 0.15);
    this.earR.rotation.set(this.earFlop[1], 0, 0.18 + (p.airborne ? 0.35 : 0) + p.steer * 0.15);

    // the wing overhead (and folding away after touchdown)
    const w = p.wing;
    this.lines.begin();
    if (w && w.open > -0.98) {
      const folding = w.open < 0, fold = folding ? -w.open : 1, open = folding ? 0.3 * fold : w.open;
      this.wingPivot.visible = true;
      const ws = { open, brakeL: w.brakeL, brakeR: w.brakeR };
      this.wing.shape(ws);
      // pitched back while running out (rising behind), banked with the turn while flying
      const rise = run ? (1 - open) * 1.25 : 0;
      this.wingPivot.position.set(0, 0.55, 0);
      // after touchdown the canopy sinks behind and crumples away
      this.wingPivot.rotation.set(rise + (folding ? (1 - fold) * 1.5 : 0), 0, -w.bank * 0.3, 'XYZ');
      this.wingPivot.scale.setScalar(0.72 * (folding ? fold * fold : 1));
      // lines from the shoulders to the canopy's underside
      this.root.updateMatrixWorld(true);
      const shoulders = [this.v.set(-0.15, 0.9, 0), this.v2.set(0.15, 0.9, 0)].map(x => x.clone().applyMatrix4(this.root.matrixWorld));
      const pt = new THREE.Vector3();
      for (const j of [1, 6, 11, 15, 20, 25, 29, 34, 39]) for (const c of [0.12, 0.6]) {
        this.wing.point(j, c, ws, pt);
        pt.applyMatrix4(this.wing.mesh.matrixWorld);
        this.lines.seg(shoulders[j < NS / 2 ? 0 : 1], pt.clone(), 0.55 * fold);
      }
    } else this.wingPivot.visible = false;
    this.lines.end();

    // shadow on the snow, fading with height
    const gy = this.groundAt(p.pos[0], p.pos[2]), h = Math.max(0, p.pos[1] - gy);
    this.shadow.position.set(p.pos[0], gy + 0.03, p.pos[2]);
    this.shadow.rotation.y = -p.yaw;
    this.shadow.scale.set(0.55 + h * 0.05, 1, 0.8 + h * 0.05);
    this.shadowK.value = 0.55 * (1 - smooth(0, 14, h));
  }

  /** the bunny's head, for the camera to look at */
  focus(o: Vec3 = [0, 0, 0]) {
    this.root.updateMatrixWorld(true);
    this.v.set(0, 0.7, 0).applyMatrix4(this.root.matrixWorld);
    o[0] = this.v.x; o[1] = this.v.y; o[2] = this.v.z;
    return o;
  }
}

/** Ski tracks: the last few hundred metres behind the skis, two slate lines in the snow. */
export class Tracks {
  readonly lines = new InkLines(1200, 1);
  private pts: { l: THREE.Vector3; r: THREE.Vector3; on: boolean }[] = [];
  push(pos: Vec3, yaw: number, grounded: boolean) {
    const last = this.pts[this.pts.length - 1];
    const c = new THREE.Vector3(...pos);
    if (last && last.l.distanceTo(c) < 0.6) return;
    const rx = Math.cos(yaw) * 0.11, rz = Math.sin(yaw) * 0.11;
    this.pts.push({ l: new THREE.Vector3(c.x - rx, c.y + 0.03, c.z - rz), r: new THREE.Vector3(c.x + rx, c.y + 0.03, c.z + rz), on: grounded });
    if (this.pts.length > 600) this.pts.shift();
    this.rebuild();
  }
  reset() { this.pts = []; this.rebuild(); }
  private rebuild() {
    const L = this.lines;
    L.begin();
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i];
      if (!a.on || !b.on || a.l.distanceTo(b.l) > 3) continue;
      const k = 0.35 * (i / this.pts.length) + 0.1;
      L.seg(a.l, b.l, k); L.seg(a.r, b.r, k);
    }
    L.end();
  }
}
