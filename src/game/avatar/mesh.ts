// Building blocks for the hand-built figures: faceted primitives, a builder that merges them into one rigidly
// skinned mesh (every vertex follows exactly one bone, so a whole figure is one draw call), and a small rig.
import * as THREE from 'three';

/** A primitive: vertices (xyz), triangles (indices) and one ink class per triangle. */
export type Part = { v: number[]; t: number[]; ink: number[] };

/**
 * A prism through elliptical rings stacked along +y. Ring i is [y, rx, rz, cx = 0, cz = 0]. `inks` gives one class per
 * segment (or one for all); the caps take the end segments' classes. Faceted by design: `sides` is small.
 */
export function rings(st: number[][], sides: number, inks: number | number[], phase = Math.PI / sides, caps = true): Part {
  const v: number[] = [], t: number[] = [], ink: number[] = [];
  const inkOf = (i: number) => (typeof inks === 'number' ? inks : inks[Math.min(i, inks.length - 1)]);
  for (const [y, rx, rz, cx = 0, cz = 0] of st) {
    for (let k = 0; k < sides; k++) {
      const a = phase + (k / sides) * Math.PI * 2;
      v.push(cx + rx * Math.cos(a), y, cz + rz * Math.sin(a));
    }
  }
  for (let i = 0; i + 1 < st.length; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
      t.push(a, d, b, a, c, d);
      ink.push(inkOf(i), inkOf(i));
    }
  }
  if (caps) {
    const n = st.length;
    const bot = v.length / 3; v.push(st[0][3] ?? 0, st[0][0], st[0][4] ?? 0);
    const top = bot + 1; v.push(st[n - 1][3] ?? 0, st[n - 1][0], st[n - 1][4] ?? 0);
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      t.push(bot, k, k1); ink.push(inkOf(0));
      t.push(top, (n - 1) * sides + k1, (n - 1) * sides + k); ink.push(inkOf(n - 2));
    }
  }
  // stacked downward (limbs hang from their joint): the same winding would face inward
  if (st[st.length - 1][0] < st[0][0]) for (let i = 0; i < t.length; i += 3) { const s = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = s; }
  return { v, t, ink };
}

/** A box w x h x d centred on the origin (a 4-sided prism), optionally tapering to `top` of its size at +y. */
export function box(w: number, h: number, d: number, ink: number, top = 1): Part {
  const s = Math.SQRT1_2 * 2;
  return rings([[-h / 2, (w / 2) * s, (d / 2) * s], [h / 2, (w / 2) * s * top, (d / 2) * s * top]], 4, ink, Math.PI / 4);
}

/** A low-poly ellipsoid: latitude rings with flat caps (a cut facet on top reads better than a pinched pole). */
export function ball(rx: number, ry: number, rz: number, sides: number, bands: number, ink: number | number[], from = 0.12, to = 0.88): Part {
  const st: number[][] = [];
  for (let i = 0; i <= bands; i++) {
    const th = Math.PI * (1 - (from + ((to - from) * i) / bands));
    st.push([ry * Math.cos(th), rx * Math.sin(th), rz * Math.sin(th)]);
  }
  return rings(st, sides, ink);
}

/** A ring (tyre, rim): a circle of radius R about the x axis, tube radius r. */
export function torus(R: number, r: number, seg: number, sides: number, ink: number): Part {
  const v: number[] = [], t: number[] = [], ink_: number[] = [];
  for (let i = 0; i < seg; i++) {
    const u = (i / seg) * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
    for (let k = 0; k < sides; k++) {
      const w = (k / sides) * Math.PI * 2 + Math.PI / sides;
      const rr = R + r * Math.cos(w);
      v.push(r * Math.sin(w), rr * cu, rr * su);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k, b = i * sides + ((k + 1) % sides);
      const c = ((i + 1) % seg) * sides + k, d = ((i + 1) % seg) * sides + ((k + 1) % sides);
      t.push(a, b, d, a, d, c);
      ink_.push(ink, ink);
    }
  }
  return orient({ v, t, ink: ink_ }, (x, y, z, o) => { const l = Math.hypot(y, z) || 1; o.set(0, (y / l) * R, (z / l) * R); });
}

/** A prism tube between two points (bike tubes, poles, hangers). */
export function tube(a: number[], b: number[], r: number, ink: number, sides = 5, r2 = r): Part {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const p = rings([[0, r, r], [len, r2, r2]], sides, ink);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return xform(p, new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1)));
}

/** Flip any triangle that faces toward its inside reference point (for shapes the ring winding does not cover). */
function orient(p: Part, inside: (x: number, y: number, z: number, out: THREE.Vector3) => void): Part {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < p.t.length; i += 3) {
    a.fromArray(p.v, p.t[i] * 3); b.fromArray(p.v, p.t[i + 1] * 3); c.fromArray(p.v, p.t[i + 2] * 3);
    n.subVectors(b, a).cross(m.subVectors(c, a));
    m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    inside(m.x, m.y, m.z, o);
    if (n.dot(m.sub(o)) < 0) { const s = p.t[i + 1]; p.t[i + 1] = p.t[i + 2]; p.t[i + 2] = s; }
  }
  return p;
}

/** Transform a part's vertices (in place) and return it. Mirroring flips the winding back so faces stay outward. */
export function xform(p: Part, m: THREE.Matrix4): Part {
  const v = new THREE.Vector3();
  for (let i = 0; i < p.v.length; i += 3) { v.fromArray(p.v, i).applyMatrix4(m); v.toArray(p.v, i); }
  if (m.determinant() < 0) for (let i = 0; i < p.t.length; i += 3) { const s = p.t[i + 1]; p.t[i + 1] = p.t[i + 2]; p.t[i + 2] = s; }
  return p;
}

export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | number[] = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(s[0], s[1], s[2]));

/** Merges parts into one flat-shaded, rigidly skinned geometry: per face an ink class and a flat normal, per vertex
 *  a normal smoothed over its own part (for the print's line pass). */
export class Builder {
  private P: number[] = []; private N: number[] = []; private S: number[] = []; private I: number[] = []; private B: number[] = [];
  private uv: number[] = [];

  /** add a part, given in its bone's frame at rest, placed by `at` (rig space: the bone's rest position) */
  add(p: Part, bone: number, at = new THREE.Vector3()) {
    const n = p.v.length / 3, sm = new Float32Array(n * 3);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
    const face: THREE.Vector3[] = [];
    for (let i = 0; i < p.t.length; i += 3) {
      a.fromArray(p.v, p.t[i] * 3); b.fromArray(p.v, p.t[i + 1] * 3); c.fromArray(p.v, p.t[i + 2] * 3);
      const fn = e.subVectors(b, a).cross(f.subVectors(c, a)).clone();
      for (let j = 0; j < 3; j++) { const k = p.t[i + j] * 3; sm[k] += fn.x; sm[k + 1] += fn.y; sm[k + 2] += fn.z; }
      face.push(fn.lengthSq() > 1e-14 ? fn.normalize() : fn.set(0, 1, 0));
    }
    for (let i = 0; i < p.t.length; i += 3) {
      const fn = face[i / 3];
      for (let j = 0; j < 3; j++) {
        const k = p.t[i + j] * 3;
        this.P.push(p.v[k] + at.x, p.v[k + 1] + at.y, p.v[k + 2] + at.z);
        this.N.push(fn.x, fn.y, fn.z);
        const l = Math.hypot(sm[k], sm[k + 1], sm[k + 2]) || 1;
        this.S.push(sm[k] / l, sm[k + 1] / l, sm[k + 2] / l);
        this.I.push(p.ink[i / 3]); this.B.push(bone);
      }
    }
  }

  /** add a flat disc in the y-z plane (x = 0) with polar uv, for shader-drawn detail (spokes) */
  disc(r: number, seg: number, bone: number, at: THREE.Vector3) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      for (const [u, w] of [[0, 0], [Math.cos(a0), Math.sin(a0)], [Math.cos(a1), Math.sin(a1)]]) {
        this.P.push(at.x, at.y + w * r, at.z + u * r); this.uv.push(u, w); this.B.push(bone);
      }
    }
  }

  geometry(skinned = true): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    if (this.uv.length) g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
    else {
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
      g.setAttribute('aSmooth', new THREE.Float32BufferAttribute(this.S, 3));
      g.setAttribute('aInk', new THREE.Float32BufferAttribute(this.I, 1));
    }
    if (skinned) {
      const n = this.B.length, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = this.B[i]; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    }
    return g;
  }

  get triangles() { return this.P.length / 9; }
}

/** [name, parent index (-1 for the root), rest offset from the parent x, y, z] */
export type BoneSpec = readonly [string, number, number, number, number];

/**
 * A skeleton kept outside the scene graph: its bones' world matrices are in the rig's own space (near the origin),
 * and the meshes bound to it (detached, identity bind matrix) are placed by their parent group. Precise far from
 * the world origin, and posed entirely under our control (update() once the pose is set).
 */
export class Rig {
  readonly bones: THREE.Bone[];
  readonly root: THREE.Bone;
  readonly skeleton: THREE.Skeleton;
  /** rest offsets from the parent, and rest positions in rig space */
  readonly rest: THREE.Vector3[];
  readonly at: THREE.Vector3[];
  constructor(readonly spec: readonly BoneSpec[]) {
    this.bones = spec.map(([name]) => Object.assign(new THREE.Bone(), { name }));
    this.rest = spec.map(([, , x, y, z]) => new THREE.Vector3(x, y, z));
    this.at = [];
    spec.forEach(([, parent], i) => {
      this.bones[i].position.copy(this.rest[i]);
      if (parent >= 0) this.bones[parent].add(this.bones[i]);
      this.at[i] = this.rest[i].clone().add(parent >= 0 ? this.at[parent] : new THREE.Vector3());
    });
    this.root = this.bones[0];
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
  }

  mesh(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.SkinnedMesh(g, m);
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(this.skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    return mesh;
  }

  reset() {
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i];
      b.position.copy(this.rest[i]); b.quaternion.identity(); b.scale.setScalar(1);
    }
  }

  update() { this.root.updateMatrixWorld(true); }

  /** pose <-> flat buffer: per bone position (3), quaternion (4), uniform scale (1) */
  get size() { return this.bones.length * 8; }
  save(o: Float32Array) {
    this.bones.forEach((b, i) => {
      const k = i * 8;
      o[k] = b.position.x; o[k + 1] = b.position.y; o[k + 2] = b.position.z;
      o[k + 3] = b.quaternion.x; o[k + 4] = b.quaternion.y; o[k + 5] = b.quaternion.z; o[k + 6] = b.quaternion.w;
      o[k + 7] = b.scale.x;
    });
  }
  load(o: Float32Array) {
    this.bones.forEach((b, i) => {
      const k = i * 8;
      b.position.set(o[k], o[k + 1], o[k + 2]);
      b.quaternion.set(o[k + 3], o[k + 4], o[k + 5], o[k + 6]).normalize();
      b.scale.setScalar(Math.max(1e-4, o[k + 7]));
    });
  }
}

/** o += w * a, aligning each quaternion's hemisphere with what o already holds (normalised later by Rig.load). */
export function accumulate(o: Float32Array, a: Float32Array, w: number, first: boolean) {
  for (let k = 0; k < o.length; k += 8) {
    if (first) { for (let j = 0; j < 8; j++) o[k + j] = a[k + j] * w; continue; }
    const s = o[k + 3] * a[k + 3] + o[k + 4] * a[k + 4] + o[k + 5] * a[k + 5] + o[k + 6] * a[k + 6] < 0 ? -w : w;
    for (let j = 0; j < 3; j++) o[k + j] += a[k + j] * w;
    for (let j = 3; j < 7; j++) o[k + j] += a[k + j] * s;
    o[k + 7] += a[k + 7] * w;
  }
}
