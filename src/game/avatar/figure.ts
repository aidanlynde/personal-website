// The figure: a 1.78 m low-poly person on a 30-bone rig, built in code, one draw call. Gear that rides on the body
// (cap, helmet, goggles, poles, brake toggles, skis, pack, harnesses) is part of the same mesh on its own bones and
// is shown or hidden by scaling its bone (0 hides it; easing the scale swaps gear without a pop).
import * as THREE from 'three';
import { K, palette, setPalette, type Palette } from './inks';
import { ball, box, Builder, M, rings, Rig, tube, xform, type BoneSpec, type Part } from './mesh';
import { AV_FRAG, AV_VERT } from './shaders';

export const B = {
  root: 0, hips: 1, spine: 2, chest: 3, neck: 4, head: 5, cap: 6, helmet: 7, goggles: 8,
  uaL: 9, faL: 10, hL: 11, poleL: 12, togL: 13, uaR: 14, faR: 15, hR: 16, poleR: 17, togR: 18,
  thL: 19, shL: 20, ftL: 21, skiL: 22, thR: 23, shR: 24, ftR: 25, skiR: 26, pack: 27, harn: 28, pod: 29,
} as const;

/** limb lengths (thigh, shin, upper arm, forearm), hip joint height at rest, ankle height */
export const LEG = 0.43, ARM_U = 0.3, ARM_F = 0.27, HIP_Y = 0.96, ANKLE = 0.08;

export const FIGURE_BONES: BoneSpec[] = [
  ['root', -1, 0, 0, 0],
  ['hips', 0, 0, HIP_Y, 0],
  ['spine', 1, 0, 0.09, 0],
  ['chest', 2, 0, 0.22, 0],
  ['neck', 3, 0, 0.2, 0],
  ['head', 4, 0, 0.06, 0],
  ['cap', 5, 0, 0, 0],
  ['helmet', 5, 0, 0, 0],
  ['goggles', 5, 0, 0, 0],
  ['uaL', 3, -0.2, 0.16, 0], ['faL', 9, 0, -ARM_U, 0], ['hL', 10, 0, -ARM_F, 0], ['poleL', 11, 0, -0.05, 0], ['togL', 11, 0, -0.05, 0],
  ['uaR', 3, 0.2, 0.16, 0], ['faR', 14, 0, -ARM_U, 0], ['hR', 15, 0, -ARM_F, 0], ['poleR', 16, 0, -0.05, 0], ['togR', 16, 0, -0.05, 0],
  ['thL', 1, -0.095, -0.02, 0], ['shL', 19, 0, -LEG, 0], ['ftL', 20, 0, -LEG, 0], ['skiL', 21, 0, -ANKLE, 0],
  ['thR', 1, 0.095, -0.02, 0], ['shR', 23, 0, -LEG, 0], ['ftR', 24, 0, -LEG, 0], ['skiR', 25, 0, -ANKLE, 0],
  ['pack', 3, 0, 0.02, 0.13],
  ['harn', 1, 0, 0, 0],
  ['pod', 1, 0, 0, 0],
];

/** The gear bones, scaled 0..1 to show them. */
export const GEAR = [B.cap, B.helmet, B.goggles, B.poleL, B.poleR, B.togL, B.togR, B.skiL, B.skiR, B.pack, B.harn, B.pod] as const;

/** ink the back and crown of a head as hair, leaving the face (front, below the brow) in skin */
function hairAtBack(p: Part): Part {
  for (let i = 0; i < p.t.length; i += 3) {
    let y = 0, z = 0;
    for (let j = 0; j < 3; j++) { y += p.v[p.t[i + j] * 3 + 1] / 3; z += p.v[p.t[i + j] * 3 + 2] / 3; }
    if (z > 0.02 && y > -0.07) p.ink[i / 3] = K.HAIR;
  }
  return p;
}

let shared: THREE.BufferGeometry | null = null;
let sharedUsers = 0;

function figureGeometry(): THREE.BufferGeometry {
  const b = new Builder(), at = (i: number) => rigAt[i];
  const rigAt = new Rig(FIGURE_BONES).at;

  // pelvis in shorts / trousers, abdomen, and the chest with its paper band (the player's mark at any distance)
  b.add(rings([[-0.1, 0.165, 0.105], [0, 0.175, 0.112], [0.09, 0.16, 0.103]], 8, K.PANTS), B.hips, at(B.hips));
  b.add(rings([[-0.05, 0.155, 0.1], [0.12, 0.16, 0.106]], 8, K.JACKET), B.spine, at(B.spine));
  b.add(rings([[-0.12, 0.16, 0.106], [-0.03, 0.172, 0.116], [0.035, 0.18, 0.118], [0.12, 0.19, 0.112], [0.19, 0.13, 0.085]], 8,
    [K.JACKET, K.TRIM, K.JACKET, K.JACKET]), B.chest, at(B.chest));
  // collar, neck, head (and a small nose: which way the head faces reads even at a distance)
  b.add(rings([[-0.05, 0.088, 0.078], [0.02, 0.072, 0.066]], 8, K.JACKET), B.neck, at(B.neck));
  b.add(rings([[-0.02, 0.05, 0.05], [0.09, 0.046, 0.046]], 6, K.SKIN), B.neck, at(B.neck));
  b.add(xform(hairAtBack(ball(0.096, 0.122, 0.106, 8, 4, K.SKIN)), M(0, 0.12, 0.004)), B.head, at(B.head));
  b.add(xform(box(0.03, 0.045, 0.04, K.SKIN, 0.4), M(0, 0.1, -0.105, -0.35)), B.head, at(B.head));

  // summer cap: a dome and a brim
  b.add(rings([[0.15, 0.104, 0.114, 0, 0.005], [0.2, 0.098, 0.108, 0, 0.008], [0.235, 0.07, 0.078], [0.25, 0.03, 0.035]], 10, K.HELMET), B.cap, at(B.cap));
  b.add(xform(box(0.16, 0.014, 0.1, K.HELMET), M(0, 0.158, -0.13, 0.12)), B.cap, at(B.cap));
  // helmet: a rounder shell with an ink rim and a short visor
  b.add(rings([[0.095, 0.124, 0.142, 0, 0.008], [0.13, 0.131, 0.149, 0, 0.008], [0.2, 0.118, 0.134, 0, 0.006], [0.255, 0.078, 0.094], [0.28, 0.03, 0.04]], 10,
    [K.INK, K.HELMET, K.HELMET, K.HELMET]), B.helmet, at(B.helmet));
  b.add(xform(box(0.15, 0.012, 0.05, K.HELMET), M(0, 0.205, -0.15, 0.25)), B.helmet, at(B.helmet));
  // goggles: a slate lens on an ink strap round the helmet
  b.add(rings([[0.135, 0.134, 0.152, 0, 0.008], [0.172, 0.13, 0.148, 0, 0.008]], 10, K.INK), B.goggles, at(B.goggles));
  b.add(xform(box(0.17, 0.056, 0.035, K.LENS, 0.95), M(0, 0.153, -0.142)), B.goggles, at(B.goggles));

  for (const [ua, fa, h, pole, tog, side] of [[B.uaL, B.faL, B.hL, B.poleL, B.togL, -1], [B.uaR, B.faR, B.hR, B.poleR, B.togR, 1]]) {
    // sleeves with paper cuffs, mitten hands
    b.add(rings([[0.035, 0.062, 0.062], [-0.15, 0.056, 0.058], [-ARM_U, 0.048, 0.05]], 6, K.JACKET), ua, at(ua));
    b.add(rings([[0.02, 0.049, 0.05], [-0.19, 0.041, 0.043], [-0.235, 0.044, 0.046], [-ARM_F + 0.01, 0.037, 0.039]], 6,
      [K.JACKET, K.TRIM, K.GLOVE]), fa, at(fa));
    b.add(xform(box(0.05, 0.1, 0.085, K.GLOVE, 0.8), M(side * 0.004, -0.05, -0.006)), h, at(h));
    // a ski pole: grip, shaft, basket
    b.add(box(0.034, 0.12, 0.034, K.INK), pole, at(pole));
    b.add(tube([0, -0.04, 0], [0, -1.18, 0], 0.0105, K.METAL, 5, 0.008), pole, at(pole));
    b.add(rings([[-1.125, 0.048, 0.048], [-1.11, 0.048, 0.048]], 6, K.INK), pole, at(pole));
    // a brake toggle: a small handle
    b.add(xform(box(0.028, 0.075, 0.028, K.PAPER), M(0, -0.01, 0)), tog, at(tog));
  }

  for (const [th, sh, ft, ski] of [[B.thL, B.shL, B.ftL, B.skiL], [B.thR, B.shR, B.ftR, B.skiR]]) {
    // shorts to above the knee, then legs (skin in summer, trousers in winter), paper socks, ink shoes
    b.add(rings([[0.045, 0.086, 0.092], [-0.27, 0.07, 0.076], [-LEG, 0.058, 0.064]], 6, [K.PANTS, K.LEGS]), th, at(th));
    b.add(rings([[0.02, 0.058, 0.064], [-0.12, 0.058, 0.066, 0, 0.008], [-0.33, 0.042, 0.046], [-LEG + 0.02, 0.045, 0.048]], 6,
      [K.LEGS, K.LEGS, K.SOCK]), sh, at(sh));
    b.add(xform(box(0.098, 0.09, 0.26, K.INK, 0.86), M(0, -0.035, -0.06)), ft, at(ft));
    // a ski under the boot: tail, waist, shovel and tip rising off the snow
    const s = Math.SQRT2;
    const st = [[-0.8, 0.05, 0.012, 0, 0.028], [-0.72, 0.054, 0.012, 0, 0.01], [-0.3, 0.046, 0.012], [0.3, 0.045, 0.012],
      [0.72, 0.055, 0.012, 0, 0.01], [0.86, 0.054, 0.011, 0, 0.04], [0.96, 0.036, 0.009, 0, 0.088]].map(([y, rx, rz, cx = 0, cz = 0]) => [y, rx * s, rz * s, cx, cz]);
    b.add(xform(rings(st, 4, K.SKI, Math.PI / 4), M(0, -0.012, -0.08, -Math.PI / 2)), ski, at(ski));
    b.add(xform(box(0.075, 0.035, 0.34, K.INK), M(0, 0.015, -0.06)), ski, at(ski));
  }

  // day pack; climbing harness (belt, chalk bag, belay loop); paraglider harness (seat board, back protector)
  b.add(xform(box(0.24, 0.32, 0.1, K.PACK, 0.84), M(0, -0.03, -0.01)), B.pack, at(B.pack));
  b.add(xform(box(0.18, 0.045, 0.02, K.INK), M(0, 0.1, -0.065)), B.pack, at(B.pack));
  b.add(rings([[-0.03, 0.172, 0.114], [0.02, 0.17, 0.112]], 8, K.INK), B.harn, at(B.harn));
  b.add(xform(box(0.07, 0.08, 0.06, K.PAPER), M(0, -0.04, 0.13)), B.harn, at(B.harn));
  b.add(xform(box(0.04, 0.07, 0.03, K.INK), M(0, -0.06, -0.12)), B.harn, at(B.harn));
  b.add(xform(box(0.4, 0.035, 0.3, K.INK), M(0, -0.12, -0.04)), B.pod, at(B.pod));
  b.add(xform(box(0.4, 0.58, 0.1, K.PACK, 0.9), M(0, 0.2, 0.17, -0.12)), B.pod, at(B.pod));
  b.add(xform(box(0.44, 0.12, 0.3, K.PACK), M(0, -0.06, 0.05)), B.pod, at(B.pod));
  return b.geometry();
}

export function figureMaterial(sun: THREE.Vector3, pal: Palette) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: AV_VERT, fragmentShader: AV_FRAG,
    uniforms: { uSun: { value: sun }, ...pal },
  });
}

/** One person: rig, mesh and palette, inside a group placed in the world. */
export class Figure {
  readonly group = new THREE.Group();
  readonly rig = new Rig(FIGURE_BONES);
  readonly bones = this.rig.bones;
  readonly mesh: THREE.SkinnedMesh;
  readonly pal = palette();
  private mat: THREE.ShaderMaterial;
  private partner: boolean;
  private winter: boolean | null = null;

  constructor(sun: THREE.Vector3, partner = false) {
    if (!shared) shared = figureGeometry();
    sharedUsers++;
    this.partner = partner;
    this.mat = figureMaterial(sun, this.pal);
    this.setWinter(false);
    this.mesh = this.rig.mesh(shared, this.mat);
    this.group.add(this.mesh);
  }

  setWinter(w: boolean) {
    if (w === this.winter) return;
    this.winter = w;
    setPalette(this.pal, w, this.partner);
  }

  dispose() {
    this.mat.dispose();
    if (--sharedUsers === 0 && shared) { shared.dispose(); shared = null; }
  }
}

// ---------------------------------------------------------------- posing helpers (no allocation per call)

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _J = new THREE.Vector3(), _d = new THREE.Vector3(), _pp = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0), DOWN = new THREE.Vector3(0, -1, 0);

/** Set a bone's local rotation from angles (x pitch forward, y twist, z sideways), applied z, then y, then x. */
export function rot(b: THREE.Object3D, x: number, y = 0, z = 0) { b.quaternion.setFromEuler(_e.set(x, y, z, 'XYZ')); }

/** Turn a bone so its world (rig-space) rotation is q. */
export function setWorldQuat(b: THREE.Object3D, q: THREE.Quaternion) {
  b.parent!.getWorldQuaternion(_qp);
  b.quaternion.copy(_qp.invert().multiply(q));
}

/** Aim a bone's -y axis (limbs and poles hang along -y) along a rig-space direction. */
export function aim(b: THREE.Object3D, dir: THREE.Vector3) {
  _q.setFromUnitVectors(DOWN, _d.copy(dir).normalize());
  setWorldQuat(b, _q);
}

/** Rig-space position of a point given in a bone's frame. */
export function worldOf(b: THREE.Object3D, x: number, y: number, z: number, out: THREE.Vector3) {
  return out.set(x, y, z).applyMatrix4(b.matrixWorld);
}

/**
 * Two-bone IK: turn `a` (thigh, upper arm) and bend `b` (shin, forearm) so the end of `b` reaches `target` (rig space),
 * the middle joint pointing toward `pole`. sign +1 for legs (knees forward), -1 for arms (elbows back). Parents of
 * `a` must have current world matrices; `a` and its children are updated.
 */
export function ik2(a: THREE.Object3D, b: THREE.Object3D, la: number, lb: number, target: THREE.Vector3, pole: THREE.Vector3, sign: number) {
  const P = a.parent!;
  _J.copy(a.position).applyMatrix4(P.matrixWorld);
  _d.subVectors(target, _J);
  const dist = Math.min(Math.max(_d.length(), Math.abs(la - lb) + 1e-3), (la + lb) * 0.9995);
  _d.normalize();
  const cosA = Math.min(1, Math.max(-1, (la * la + dist * dist - lb * lb) / (2 * la * dist)));
  const cosK = Math.min(1, Math.max(-1, (la * la + lb * lb - dist * dist) / (2 * la * lb)));
  const bend = Math.PI - Math.acos(cosK), sinA = Math.sqrt(1 - cosA * cosA);
  _pp.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_pp.lengthSq() < 1e-8) _pp.set(0, 0, -sign).addScaledVector(_d, _d.z * sign);
  _pp.normalize();
  _u.copy(_d).multiplyScalar(cosA).addScaledVector(_pp, sinA);
  _f.copy(_pp).multiplyScalar(cosA).addScaledVector(_d, -sinA);
  _Y.copy(_u).negate(); _Z.copy(_f).multiplyScalar(-sign); _X.crossVectors(_Y, _Z);
  _q.setFromRotationMatrix(_m.makeBasis(_X, _Y, _Z));
  P.getWorldQuaternion(_qp);
  a.quaternion.copy(_qp.invert().multiply(_q));
  b.quaternion.setFromAxisAngle(X_AXIS, -sign * bend);
  a.updateMatrixWorld(true);
}
