// The player's gear that is not worn: the mountain bike (its own small rig), the paraglider wing (rebuilt each frame
// as it inflates, banks and brakes), lift cabins and chairs, ink lines (wing lines, brake lines, the rope) and the
// contact shadow. The shadow stays on the ground while the rider and equipment rotate together.
import * as THREE from 'three';
import type { Lift } from '../types';
import { figureMaterial } from './figure';
import { K, type Palette } from './inks';
import { box, Builder, M, rings, Rig, torus, tube, xform, type BoneSpec } from './mesh';
import { LINE_FRAG, LINE_VERT, SHADOW_FRAG, SHADOW_VERT, SPOKE_FRAG, SPOKE_VERT, WING_FRAG, WING_VERT } from './shaders';

const _e = new THREE.Euler();
// max-blended layers (spokes, lines, the shadow) write no depth, so they draw after every opaque layer of the
// scene (terrain, buildings, trails up to renderOrder 8): anything drawn later would paint over them
const maxBlend = { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, depthWrite: false } as const;

// ---------------------------------------------------------------- mountain bike (29er hardtail, size L)

/** front axle, rear axle, bottom bracket, head tube top, the head tube's axis (up and back), wheel radius */
const AXLE_F = new THREE.Vector3(0, 0.37, -0.775), AXLE_R = new THREE.Vector3(0, 0.37, 0.44), BB = new THREE.Vector3(0, 0.33, 0);
const HEAD = new THREE.Vector3(0, 0.975, -0.495), HEAD_AXIS = new THREE.Vector3(0, 0.906, 0.423);
export const WHEEL_R = 0.37, CRANK = 0.17;

export const BK = { root: 0, fork: 1, wheelF: 2, wheelR: 3, crank: 4, pedalL: 5, pedalR: 6 } as const;
const BIKE_BONES: BoneSpec[] = [
  ['root', -1, 0, 0, 0],
  ['fork', 0, HEAD.x, HEAD.y, HEAD.z],
  ['wheelF', 1, AXLE_F.x - HEAD.x, AXLE_F.y - HEAD.y, AXLE_F.z - HEAD.z],
  ['wheelR', 0, AXLE_R.x, AXLE_R.y, AXLE_R.z],
  ['crank', 0, BB.x, BB.y, BB.z],
  // at phase 0 the cranks are level, right foot forward (the bike controller rests the cranks at multiples of pi)
  ['pedalL', 4, -0.13, 0, CRANK],
  ['pedalR', 4, 0.13, 0, -CRANK],
];
/** grips in the fork's frame, the saddle top in the frame's */
export const GRIP = new THREE.Vector3(0.34, 1.03 - HEAD.y, -0.535 - HEAD.z), SADDLE = new THREE.Vector3(0, 1.035, 0.17);

function bikeGeometry(): { body: THREE.BufferGeometry; spokes: THREE.BufferGeometry } {
  const b = new Builder(), O = new THREE.Vector3();
  // frame: down tube, top tube, seat tube, head tube, stays; seatpost and saddle
  b.add(tube([-0.045, 0.33, 0], [0.045, 0.33, 0], 0.026, K.METAL, 6), BK.root, O);
  b.add(tube([0, 0.34, -0.02], [0, 0.865, -0.535], 0.029, K.FRAME, 6), BK.root, O);
  b.add(tube([0, 0.8, 0.135], [0, 0.945, -0.505], 0.022, K.FRAME, 6), BK.root, O);
  b.add(tube([0, 0.34, 0], [0, 0.865, 0.15], 0.023, K.FRAME, 6), BK.root, O);
  b.add(tube([0, 0.855, -0.552], [0, 0.985, -0.491], 0.031, K.FRAME, 6), BK.root, O);
  for (const s of [-1, 1]) {
    b.add(tube([s * 0.065, 0.37, 0.44], [s * 0.02, 0.8, 0.14], 0.012, K.FRAME), BK.root, O);
    b.add(tube([s * 0.065, 0.37, 0.44], [s * 0.03, 0.33, 0.03], 0.014, K.FRAME), BK.root, O);
  }
  b.add(tube([0, 0.85, 0.147], [0, 1.0, 0.185], 0.014, K.METAL), BK.root, O);
  b.add(xform(rings([[-0.13, 0.072, 0.022], [0, 0.06, 0.026], [0.08, 0.032, 0.022], [0.15, 0.02, 0.016]], 6, K.INK), M(0, 1.012, 0.17, -Math.PI / 2)), BK.root, O);
  // fork, stem, riser bar, grips, levers: they turn with the steering
  const F = (x: number, y: number, z: number) => [x - HEAD.x, y - HEAD.y, z - HEAD.z];
  b.add(tube(F(-0.075, 0.85, -0.555), F(0.075, 0.85, -0.555), 0.024, K.INK), BK.fork, HEAD);
  for (const s of [-1, 1]) {
    b.add(tube(F(s * 0.062, 0.85, -0.555), F(s * 0.062, 0.63, -0.657), 0.018, K.METAL), BK.fork, HEAD);
    b.add(tube(F(s * 0.062, 0.65, -0.648), F(s * 0.056, 0.37, -0.775), 0.025, K.INK), BK.fork, HEAD);
    b.add(tube(F(s * 0.1, 1.012, -0.56), F(s * 0.38, 1.032, -0.53), 0.014, K.METAL), BK.fork, HEAD);
    b.add(tube(F(s * 0.29, 1.03, -0.534), F(s * 0.4, 1.034, -0.528), 0.02, K.INK), BK.fork, HEAD);
    b.add(tube(F(s * 0.24, 1.035, -0.54), F(s * 0.3, 1.02, -0.62), 0.008, K.INK), BK.fork, HEAD);
  }
  b.add(tube(F(-0.1, 1.012, -0.56), F(0.1, 1.012, -0.56), 0.016, K.METAL), BK.fork, HEAD);
  b.add(tube(F(0, 0.985, -0.491), F(0, 1.012, -0.56), 0.02, K.INK), BK.fork, HEAD);
  // wheels: tyres and hubs (rims and spokes are drawn by the spoke discs)
  for (const [bone, at] of [[BK.wheelF, AXLE_F], [BK.wheelR, AXLE_R]] as const) {
    b.add(torus(WHEEL_R - 0.034, 0.034, 18, 4, K.INK), bone, at);
    b.add(tube([-0.055, 0, 0], [0.055, 0, 0], 0.028, K.METAL, 6), bone, at);
  }
  // cranks, chainring, pedals
  b.add(tube([0.08, 0, 0], [0.12, 0, -CRANK], 0.015, K.METAL), BK.crank, BB);
  b.add(tube([-0.08, 0, 0], [-0.12, 0, CRANK], 0.015, K.METAL), BK.crank, BB);
  b.add(tube([-0.085, 0, 0], [0.085, 0, 0], 0.013, K.METAL), BK.crank, BB);
  b.add(xform(rings([[-0.005, 0.085, 0.085], [0.005, 0.085, 0.085]], 10, K.INK), M(0.06, 0, 0, 0, 0, -Math.PI / 2)), BK.crank, BB);
  for (const [bone, s] of [[BK.pedalL, -1], [BK.pedalR, 1]] as const) {
    const rest = BIKE_BONES[bone];
    b.add(xform(box(0.1, 0.024, 0.09, K.INK), M(s * 0.04, 0, 0)), bone, new THREE.Vector3(rest[2], rest[3] + BB.y, rest[4]));
  }
  const sp = new Builder();
  sp.disc(WHEEL_R - 0.05, 18, BK.wheelF, AXLE_F);
  sp.disc(WHEEL_R - 0.05, 18, BK.wheelR, AXLE_R);
  return { body: b.geometry(), spokes: sp.geometry() };
}

export class Bike {
  readonly rig = new Rig(BIKE_BONES);
  readonly bones = this.rig.bones;
  readonly group = new THREE.Group();
  private geo = bikeGeometry();
  private mat: THREE.ShaderMaterial;
  private spokeMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: SPOKE_VERT, fragmentShader: SPOKE_FRAG, uniforms: { uBlur: { value: 0 } }, side: THREE.DoubleSide, ...maxBlend,
  });
  private spin = 0;

  constructor(sun: THREE.Vector3, pal: Palette) {
    this.mat = figureMaterial(sun, pal);
    this.group.add(this.rig.mesh(this.geo.body, this.mat));
    const s = this.rig.mesh(this.geo.spokes, this.spokeMat);
    s.renderOrder = 9;
    this.group.add(s);
  }

  /** Pose the bike: lean and pitch about the ground point under the bottom bracket, steering, crank and wheels. */
  pose(dt: number, pitch: number, roll: number, steer: number, crank: number, speed: number, scale: number, tip: number) {
    const r = this.bones;
    this.rig.reset();
    this.spin = (this.spin + (speed / WHEEL_R) * dt) % (Math.PI * 2);
    r[BK.root].quaternion.setFromEuler(_e.set(pitch, 0, -roll - tip * 1.42 * Math.sign(roll || 1), 'XYZ'));
    r[BK.root].position.set(tip * 0.5 * Math.sign(roll || 1), 0, 0);
    r[BK.root].scale.setScalar(Math.max(1e-4, scale));
    r[BK.fork].quaternion.setFromAxisAngle(HEAD_AXIS, -steer);
    r[BK.wheelF].rotation.x = -this.spin;
    r[BK.wheelR].rotation.x = -this.spin;
    r[BK.crank].rotation.x = -crank;
    r[BK.pedalL].rotation.x = crank;
    r[BK.pedalR].rotation.x = crank;
    this.spokeMat.uniforms.uBlur.value = Math.min(1, Math.max(0, (speed - 2.5) / 6));
    this.rig.update();
  }

  dispose() { this.geo.body.dispose(); this.geo.spokes.dispose(); this.mat.dispose(); this.spokeMat.dispose(); }
}

// ---------------------------------------------------------------- paraglider wing

/** cells, span stations (ribs and mid-cells), the profile loop (chord 0 = leading edge, surface +1 top / -1 bottom) */
const CELLS = 20, NS = CELLS * 2 + 1;
const LOOP: [number, number][] = [[1, 0], [0.62, 1], [0.3, 1], [0.1, 1], [0, 0], [0.12, -1], [0.45, -1]];
const LP = LOOP.length;
/** line length (arc radius), centre chord, arc half-angle */
export const WING_R = 6.8;
const C0 = 2.5, TH = 0.74;

export type WingState = { open: number; brakeL: number; brakeR: number };

const top = (c: number) => 2.6 * Math.sqrt(c) * Math.pow(1 - c, 1.5) * 0.14;
const bot = (c: number) => 2.6 * Math.sqrt(c) * (1 - c) * (1 - c) * 0.035;
const hash = (j: number) => { const x = Math.sin(j * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };

/** A point of the canopy in the wing's frame (origin at the pilot's harness, +y up to the wing, -z forward). */
export function wingPoint(j: number, c: number, surf: number, w: WingState, o: THREE.Vector3) {
  const s = -1 + j / CELLS, open = w.open;
  const th = s * TH * (0.5 + 0.5 * open);
  const chord = C0 * Math.sqrt(1 - 0.8 * s * s);
  const mid = j % 2 === 1 ? 1 : 0;
  // the profile, billowing between the ribs; brakes pull the trailing edge down, more toward the tips
  let h = surf > 0 ? top(c) * (1 + 0.28 * mid) : surf < 0 ? -bot(c) * (1 + 0.5 * mid) : 0;
  h *= chord;
  const brake = s < 0 ? w.brakeL : w.brakeR;
  h -= brake * 0.95 * c * c * (0.35 + 0.65 * Math.abs(s));
  // not yet flying: the cloth sags and crumples
  const slack = (1 - open) * (0.35 + 0.65 * hash(j >> 1)) * 0.9;
  const R = WING_R * (0.92 + 0.08 * open) + h - slack;
  o.set(R * Math.sin(th), R * Math.cos(th), (c - 0.3) * chord - slack * 0.4);
  return o;
}

export class Wing {
  readonly pivot = new THREE.Group();
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private grid = new Float32Array(NS * LP * 3);
  private idx: Uint16Array;
  private mat: THREE.ShaderMaterial;
  private v = new THREE.Vector3();

  constructor(sun: THREE.Vector3, pal: Palette) {
    const tri: number[] = [], ink: number[] = [];
    const g = (j: number, p: number) => j * LP + (p % LP);
    for (let j = 0; j + 1 < NS; j++) {
      const cell = j >> 1, tip = cell < 4 || cell >= CELLS - 4;
      for (let p = 0; p < LP; p++) {
        const a = g(j, p), b = g(j, p + 1), c = g(j + 1, p), d = g(j + 1, p + 1);
        // top: slate centre, sage tips, a paper stripe along the span; underside sage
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
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: WING_VERT, fragmentShader: WING_FRAG, side: THREE.DoubleSide,
      uniforms: { uSun: { value: sun }, ...pal },
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.pivot.add(this.mesh);
  }

  /** Rebuild the canopy for this frame's inflation and brakes. */
  shape(w: WingState) {
    const G = this.grid, v = this.v;
    for (let j = 0; j < NS; j++) for (let p = 0; p < LP; p++) {
      wingPoint(j, LOOP[p][0], LOOP[p][1], w, v);
      v.toArray(G, (j * LP + p) * 3);
    }
    const P = this.pos, I = this.idx;
    for (let i = 0; i < I.length; i++) { const k = I[i] * 3; P[i * 3] = G[k]; P[i * 3 + 1] = G[k + 1]; P[i * 3 + 2] = G[k + 2]; }
    (this.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}

/** where the line sets attach under the canopy (span station, chord) and where brake lines meet the trailing edge */
export const WING_ROWS = [0.1, 0.38, 0.7];
export const WING_SPANS = [1, 5, 9, 13, 17];
export const BRAKE_SPANS = [1, 4, 8, 12];
export const NS_WING = NS;

// ---------------------------------------------------------------- ink lines

export class InkLines {
  readonly mesh: THREE.LineSegments;
  private pos: Float32Array;
  private ink: Float32Array;
  private n = 0;
  constructor(private max = 192) {
    this.pos = new Float32Array(max * 6);
    this.ink = new Float32Array(max * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aInk', new THREE.BufferAttribute(this.ink, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, ...maxBlend });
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
    this.mesh.visible = this.n > 0;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

// ---------------------------------------------------------------- lifts

export type CarKind = 'gondola' | 'chair' | 'tbar' | 'cablecar' | 'train';
export const carKind = (t: Lift['type']): CarKind =>
  t === 'chair_lift' ? 'chair' : t === 't-bar' || t === 'drag_lift' ? 'tbar' : t === 'cable_car' ? 'cablecar'
    : t === 'funicular' || t === 'rack_railway' ? 'train' : 'gondola';

/** Where the rider rests in each car's frame (origin at pose.pos, -z the direction of travel), and how. */
export const SEAT: Record<CarKind, { at: [number, number, number]; seated: boolean }> = {
  gondola: { at: [.46, 0.46, 0], seated: true },
  chair: { at: [0, 0, 0], seated: true },
  tbar: { at: [0, 0, 0], seated: false },
  cablecar: { at: [0.5, 0, -1.2], seated: false },
  train: { at: [0.6, 0, -2], seated: false },
};

function cabin(b: Builder, w: number, d: number, h: number, waist: number, posts: number, doors = false) {
  const O = new THREE.Vector3();
  b.add(xform(box(w, 0.08, d, K.CABIN), M(0, 0.04, 0)), 0, O);
  for (const s of [-1, 1]) {
    if (!doors) b.add(xform(box(w, waist, 0.05, K.CABIN), M(0, waist / 2, s * (d / 2 - 0.025))), 0, O);
    b.add(xform(box(0.05, waist, d, K.CABIN), M(s * (w / 2 - 0.025), waist / 2, 0)), 0, O);
    b.add(xform(box(w, 0.16, 0.05, K.CABIN), M(0, h - 0.2, s * (d / 2 - 0.025))), 0, O);
    b.add(xform(box(0.05, 0.16, d, K.CABIN), M(s * (w / 2 - 0.025), h - 0.2, 0)), 0, O);
    for (let i = 0; i < posts; i++) {
      const z = posts === 1 ? 0 : -d / 2 + 0.05 + (i / (posts - 1)) * (d - 0.1);
      for (const x of [-1, 1]) b.add(xform(box(0.07, h - waist, 0.07, K.CABIN), M(x * (w / 2 - 0.035), (h + waist) / 2, s * Math.abs(z) || z)), 0, O);
    }
  }
  b.add(xform(box(w + 0.06, 0.1, d + 0.06, K.PAPER), M(0, h - 0.05, 0)), 0, O);
  b.add(xform(box(w * 0.7, 0.14, d * 0.7, K.PAPER, 0.6), M(0, h + 0.07, 0)), 0, O);
}

export function carGeometry(k: CarKind, hang: number, doors = false): THREE.BufferGeometry {
  const b = new Builder(), O = new THREE.Vector3();
  if (k === 'gondola') {
    cabin(b, 1.5, 1.5, 1.95, 0.85, 1, doors);
    for (const s of [-1, 1]) {
      const bench = doors ? box(.32,.08,1.3,K.INK) : box(1.3,.08,.36,K.INK);
      b.add(xform(bench, doors ? M(s*.55,.42,0) : M(0,.42,s*.52)),0,O);
    }
    b.add(tube([0, 2.0, 0], [0, 2.4, 0.25], 0.045, K.METAL), 0, O);
    b.add(tube([0, 2.4, 0.25], [0, hang - 0.1, 0.05], 0.045, K.METAL), 0, O);
    b.add(xform(box(0.18, 0.18, 0.36, K.INK), M(0, hang, 0)), 0, O);
  } else if (k === 'chair') {
    b.add(xform(box(1.9, 0.07, 0.5, K.CABIN), M(0, -0.035, 0.02)), 0, O);
    b.add(xform(box(1.9, 0.5, 0.06, K.CABIN), M(0, 0.3, 0.27, 0.16)), 0, O);
    for (const s of [-1, 1]) {
      b.add(tube([s * 0.97, -0.05, 0.25], [s * 0.97, 0.62, 0.22], 0.025, K.METAL), 0, O);
      b.add(tube([s * 0.97, 0.62, 0.22], [s * 0.97, 0.6, -0.36], 0.022, K.METAL), 0, O);
    }
    b.add(tube([-0.97, 0.6, -0.36], [0.97, 0.6, -0.36], 0.022, K.METAL), 0, O);
    b.add(tube([0, 0.6, -0.36], [0, -0.38, -0.46], 0.02, K.METAL), 0, O);
    b.add(tube([-0.6, -0.4, -0.46], [0.6, -0.4, -0.46], 0.022, K.METAL), 0, O);
    b.add(tube([0, 0.5, 0.34], [0, 1.1, 0.42], 0.04, K.METAL), 0, O);
    b.add(tube([0, 1.1, 0.42], [0, hang - 0.1, 0.02], 0.04, K.METAL), 0, O);
    b.add(xform(box(0.16, 0.18, 0.34, K.INK), M(0, hang, 0)), 0, O);
  } else if (k === 'tbar') {
    b.add(tube([-0.3, 0.72, 0.15], [0.75, 0.72, 0.15], 0.03, K.METAL), 0, O);
    b.add(tube([0.3, 0.72, 0.15], [0.3, 1.9, 0.4], 0.022, K.METAL), 0, O);
    b.add(xform(box(0.13, 0.45, 0.13, K.CABIN), M(0.3, 2.1, 0.44, -0.2)), 0, O);
    b.add(tube([0.3, 2.3, 0.48], [0.3, hang, 1.0], 0.012, K.INK, 4), 0, O);
  } else if (k === 'cablecar') {
    cabin(b, 2.6, 4.4, 2.35, 1.0, 3, doors);
    b.add(tube([0, 2.4, 0], [0, hang - 0.4, 0], 0.08, K.METAL), 0, O);
    b.add(xform(box(0.5, 0.45, 1.6, K.INK), M(0, hang - 0.2, 0)), 0, O);
  } else {
    cabin(b, 2.6, 7.6, 2.55, 0.95, 5);
    b.add(xform(box(2.2, 0.6, 6.8, K.INK), M(0, -0.32, 0)), 0, O);
  }
  return b.geometry(false);
}

/** cable height above pose.pos for each car (see AvatarPose.lift) */
export const HANG: Record<CarKind, number> = { gondola: 3, chair: 2.4, tbar: 4.6, cablecar: 5, train: 0 };

export class LiftCars {
  readonly group = new THREE.Group();
  private meshes = {} as Record<CarKind, THREE.Mesh>;
  private mat: THREE.ShaderMaterial;
  private doors: {kind: CarKind; panel: THREE.Mesh; side: number; width: number}[] = [];
  private shown: CarKind | null = null;
  constructor(sun: THREE.Vector3, pal: Palette) {
    this.mat = figureMaterial(sun, pal);
    for (const k of ['gondola', 'chair', 'tbar', 'cablecar', 'train'] as CarKind[]) {
      const m = new THREE.Mesh(carGeometry(k, HANG[k], true), this.mat);
      // Split panels slide into the jambs. The distant traffic uses a single closed mesh.
      if (k === 'cablecar' || k === 'gondola') {
        const [width,depth,h] = k === 'cablecar' ? [2.6,4.4,1] : [1.5,1.5,.85];
        for (const side of [-1,1]) {
          const b = new Builder(), o = new THREE.Vector3();
          for (const end of [-1,1]) {
            const z = end*(depth/2-.025);
            b.add(xform(box(width/2,h,.05,K.CABIN), M(0,h/2,z)),0,o);
            b.add(xform(box(.04,.8,.05,K.METAL), M(-side*(width/4-.02),h+.4,z)),0,o);
          }
          const panel = new THREE.Mesh(b.geometry(false), this.mat);
          m.add(panel);
          this.doors.push({kind:k,panel,side,width});
        }
      }
      m.frustumCulled = false; m.visible = false;
      this.meshes[k] = m; this.group.add(m);
    }
  }
  show(k: CarKind | null, yaw: number, open = 0) {
    for (const {kind,panel,side,width} of this.doors) if (kind === k) {
      panel.scale.x = 1-.82*open;
      panel.position.x = side*width*(2-panel.scale.x)/4;
    }
    if (k !== this.shown) { for (const [name, m] of Object.entries(this.meshes)) m.visible = name === k; this.shown = k; }
    this.group.rotation.set(0, -yaw, 0);
    this.group.visible = k !== null;
  }
  dispose() { for (const d of this.doors) d.panel.geometry.dispose(); for (const m of Object.values(this.meshes)) m.geometry.dispose(); this.mat.dispose(); }
}

// ---------------------------------------------------------------- contact shadow

export class Shadow {
  readonly mesh: THREE.Mesh;
  readonly k = { value: 0 };
  constructor() {
    const P: number[] = [], U: number[] = [];
    const seg = 20;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      for (const [u, w] of [[0, 0], [Math.cos(a1), Math.sin(a1)], [Math.cos(a0), Math.sin(a0)]]) { P.push(u, 0, w); U.push(u, w); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(U, 2));
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG, uniforms: { uK: this.k }, ...maxBlend });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
