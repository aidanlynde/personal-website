// Faceted primitives and a builder that merges them into one flat-shaded geometry with an ink class per face, ported
// from the site's avatar kit. Lighting uses the flat face normal (facets read as cut planes of tone); the geo target
// gets a normal smoothed within each part, so the print draws lines around parts, not along every facet.
import * as THREE from 'three';

export type Part = { v: number[]; t: number[]; ink: number[] };

/** A prism through elliptical rings stacked along +y. Ring i is [y, rx, rz, cx = 0, cz = 0]. */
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
  if (st[st.length - 1][0] < st[0][0]) for (let i = 0; i < t.length; i += 3) { const s = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = s; }
  return { v, t, ink };
}

export function box(w: number, h: number, d: number, ink: number, top = 1): Part {
  const s = Math.SQRT1_2 * 2;
  return rings([[-h / 2, (w / 2) * s, (d / 2) * s], [h / 2, (w / 2) * s * top, (d / 2) * s * top]], 4, ink, Math.PI / 4);
}

/** A low-poly ellipsoid: latitude rings with flat caps. */
export function ball(rx: number, ry: number, rz: number, sides: number, bands: number, ink: number | number[], from = 0.12, to = 0.88): Part {
  const st: number[][] = [];
  for (let i = 0; i <= bands; i++) {
    const th = Math.PI * (1 - (from + ((to - from) * i) / bands));
    st.push([ry * Math.cos(th), rx * Math.sin(th), rz * Math.sin(th)]);
  }
  return rings(st, sides, ink);
}

/** A ring of radius R in the x-y plane (facing z), tube radius r; inks alternate per segment. */
export function hoop(R: number, r: number, seg: number, sides: number, inks: number[]): Part {
  const v: number[] = [], t: number[] = [], ink: number[] = [];
  for (let i = 0; i < seg; i++) {
    const u = (i / seg) * Math.PI * 2;
    for (let k = 0; k < sides; k++) {
      const w = (k / sides) * Math.PI * 2;
      const rr = R + r * Math.cos(w);
      v.push(rr * Math.cos(u), rr * Math.sin(u), r * Math.sin(w));
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k, b = i * sides + ((k + 1) % sides);
      const c = ((i + 1) % seg) * sides + k, d = ((i + 1) % seg) * sides + ((k + 1) % sides);
      t.push(a, d, b, a, c, d);
      const q = inks[Math.floor(i / (seg / inks.length)) % inks.length];
      ink.push(q, q);
    }
  }
  return { v, t, ink };
}

/** A prism tube between two points. */
export function tube(a: number[], b: number[], r: number, ink: number, sides = 5, r2 = r): Part {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const p = rings([[0, r, r], [len, r2, r2]], sides, ink);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return xform(p, new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1)));
}

/** A flat quad (two-sided by duplicating the faces): corners in order. */
export function panel(corners: number[][], ink: number, backInk = ink): Part {
  const v = corners.flat();
  return { v, t: [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2], ink: [ink, ink, backInk, backInk] };
}

export function xform(p: Part, m: THREE.Matrix4): Part {
  const v = new THREE.Vector3();
  for (let i = 0; i < p.v.length; i += 3) { v.fromArray(p.v, i).applyMatrix4(m); v.toArray(p.v, i); }
  if (m.determinant() < 0) for (let i = 0; i < p.t.length; i += 3) { const s = p.t[i + 1]; p.t[i + 1] = p.t[i + 2]; p.t[i + 2] = s; }
  return p;
}

export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | number[] = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(s[0], s[1], s[2]));

export class Builder {
  private P: number[] = []; private N: number[] = []; private S: number[] = []; private I: number[] = [];

  add(p: Part, m?: THREE.Matrix4) {
    if (m) p = xform({ v: [...p.v], t: [...p.t], ink: p.ink }, m);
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
        this.P.push(p.v[k], p.v[k + 1], p.v[k + 2]);
        this.N.push(fn.x, fn.y, fn.z);
        const l = Math.hypot(sm[k], sm[k + 1], sm[k + 2]) || 1;
        this.S.push(sm[k] / l, sm[k + 1] / l, sm[k + 2] / l);
        this.I.push(p.ink[i / 3]);
      }
    }
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('aSmooth', new THREE.Float32BufferAttribute(this.S, 3));
    g.setAttribute('aInk', new THREE.Float32BufferAttribute(this.I, 1));
    return g;
  }
}
