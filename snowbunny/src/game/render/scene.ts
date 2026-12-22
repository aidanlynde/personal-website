// The daily mountain as meshes: the course terrain (a dense ribbon that follows the run), the ranges around it, the
// forest, and the props (rings, gates, kickers, carrots, the finish, a windsock at the launch).
import * as THREE from 'three';
import { COURSE_RANGE, type Course } from '../course';
import { clamp, smooth } from '../math';
import { inkMaterial, K } from './inks';
import { ball, Builder, hoop, M, panel, rings, tube } from './mesh';
import { TERRAIN_FRAG, TERRAIN_VERT, TREE_FRAG, TREE_VERT } from './shaders';

const mat = (vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, uniforms, ...extra });

/** columns across the run: dense on the piste, coarse up the walls */
function columns() {
  const d: number[] = [];
  for (let x = -640; x <= 640;) {
    d.push(x);
    const a = Math.abs(x);
    x += a < 70 ? 2 : a < 130 ? 4 : a < 330 ? 10 : 20;
  }
  return d;
}

export function terrainMaterial(sun: THREE.Vector3, backdrop = false) {
  return mat(TERRAIN_VERT, TERRAIN_FRAG, {
    uSun: { value: sun }, uLinePx: { value: 1 }, uFar: { value: 2600 }, uBackdrop: { value: backdrop ? 1 : 0 },
  }, { side: THREE.FrontSide });
}

function courseTerrain(c: Course, material: THREE.ShaderMaterial) {
  const { zTop, zEnd } = COURSE_RANGE(c);
  const cols = columns(), nc = cols.length;
  const rowsZ: number[] = [];
  for (let z = zTop; z >= zEnd; z -= 2) rowsZ.push(z);
  const nr = rowsZ.length;
  const pos = new Float32Array(nr * nc * 3), nor = new Float32Array(nr * nc * 3), piste = new Float32Array(nr * nc);
  const e = 0.8;
  for (let i = 0; i < nr; i++) {
    const z = rowsZ[i], cx = c.centre(z), w = c.halfWidth(z);
    for (let j = 0; j < nc; j++) {
      const x = cx + cols[j], k = i * nc + j;
      const y = c.terrain(x, z);
      pos.set([x, y, z], k * 3);
      const gx = (c.terrain(x + e, z) - c.terrain(x - e, z)) / (2 * e), gz = (c.terrain(x, z + e) - c.terrain(x, z - e)) / (2 * e);
      const m = Math.hypot(gx, 1, gz);
      nor.set([-gx / m, 1 / m, -gz / m], k * 3);
      piste[k] = z < c.landing.z0 ? 1 - smooth(w - 1.5, w + 1.5, Math.abs(cols[j])) : 0;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i + 1 < nr; i++) for (let j = 0; j + 1 < nc; j++) {
    const a = i * nc + j, b = a + 1, cc = a + nc, d = cc + 1;
    idx.push(a, b, cc, b, d, cc);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aPiste', new THREE.BufferAttribute(piste, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return new THREE.Mesh(g, material);
}

/** the ranges around the run: the course's own walls grow into ridged peaks out to the horizon */
function backdrop(c: Course, material: THREE.ShaderMaterial) {
  const { zTop, zEnd } = COURSE_RANGE(c);
  const n = 220, span = 16000, zc = (zTop + zEnd) / 2;
  const hash = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7 + c.seed % 1000) * 43758.5453; return s - Math.floor(s); };
  const vn = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  const ridged = (x: number, z: number) => {
    // broad ridges only: the grid is 40-200 m, so anything finer would print as needles
    let a = 1, f = 1 / 2600, s = 0;
    for (let o = 0; o < 3; o++) { s += a * (1 - Math.abs(vn(x * f, z * f) * 2 - 1)) ** 1.5; a *= 0.45; f *= 2.0; }
    return s;
  };
  // columns relative to the run's centre: fine near it (where the course mesh hides it), coarse far out
  const cols: number[] = [];
  for (let d = -span / 2; d <= span / 2;) { cols.push(d); const a = Math.abs(d); d += a < 700 ? 40 : a < 2500 ? 90 : 200; }
  const nc = cols.length;
  const pos = new Float32Array(n * nc * 3);
  for (let i = 0; i < n; i++) for (let j = 0; j < nc; j++) {
    const z = zc + (i / (n - 1) - 0.5) * span;
    const zz = clamp(z, zEnd, zTop);
    const x = c.centre(zz) + cols[j];
    const d = Math.abs(cols[j]);
    // sunk well below the course mesh (which reaches 640 m out) so it never pokes through
    let y = c.terrain(x, zz) - 80 * (1 - smooth(560, 700, d));
    y += ridged(x, z) * 750 * smooth(500, 2600, d + Math.max(0, z - zTop) * 0.5);
    // beyond the ends of the run, the valley keeps falling and the summit keeps rising
    if (z > zTop) y += (z - zTop) * 0.25;
    if (z < zEnd) y -= (zEnd - z) * 0.22;
    pos.set([x, y, z], (i * nc + j) * 3);
  }
  const idx: number[] = [];
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j + 1 < nc; j++) {
    const a = i * nc + j, b = a + 1, cc = a + nc, d = cc + 1;
    idx.push(a, b, cc, b, d, cc);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPiste', new THREE.BufferAttribute(new Float32Array(n * nc), 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

function forest(c: Course, sun: THREE.Vector3) {
  // a unit tree: trunk below 0.12, three stacked cones
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.03, 0.04, 0.14, 5).translate(0, 0.05, 0); parts.push(trunk);
  for (let i = 0; i < 3; i++) {
    const r = 0.34 - i * 0.08, h = 0.42 - i * 0.04, y = 0.12 + i * 0.24 + h / 2;
    parts.push(new THREE.ConeGeometry(r, h, 7).translate(0, y, 0));
  }
  const geo = mergeGeometries(parts);
  const m = mat(TREE_VERT, TREE_FRAG, { uSun: { value: sun } });
  const inst = new THREE.InstancedMesh(geo, m, c.trees.length);
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  c.trees.forEach((t, i) => {
    p.set(t.x, c.terrain(t.x, t.z) - 0.3, t.z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.399) % 6.28);
    s.set(t.h * 0.75, t.h, t.h * 0.75);
    inst.setMatrixAt(i, mm.compose(p, q, s));
  });
  inst.computeBoundingSphere();
  return inst;
}

function mergeGeometries(gs: THREE.BufferGeometry[]) {
  const pos: number[] = [], nor: number[] = [];
  for (const g of gs) {
    const ng = g.index ? g.toNonIndexed() : g;
    pos.push(...(ng.attributes.position.array as Float32Array));
    nor.push(...(ng.attributes.normal.array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

// ------------------------------------------------------------------ props
export function carrotGeometry() {
  const b = new Builder();
  b.add(rings([[-0.42, 0.02, 0.02], [-0.2, 0.07, 0.07], [0.05, 0.11, 0.11], [0.12, 0.1, 0.1]], 6, K.CARROT));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    b.add(tube([0, 0.1, 0], [Math.cos(a) * 0.09, 0.36, Math.sin(a) * 0.09], 0.035, K.LEAF, 4, 0.012));
  }
  return b.geometry();
}

export function ringGeometry(r: number, next: boolean) {
  const b = new Builder();
  b.add(hoop(r, 0.22, 28, 5, next ? [K.RING_NEXT, K.PAPER] : [K.RING, K.PAPER]));
  return b.geometry();
}

function gateGeometry(half: number, side: number) {
  const b = new Builder(), flag = side > 0 ? K.FLAG_A : K.FLAG_B;
  for (const s of [-1, 1]) {
    const x = s * half;
    b.add(tube([x, -0.2, 0], [x, 2.3, 0], 0.04, K.POST, 5));
    b.add(panel([[x, 1.2, 0], [x + s * 0.75, 1.3, 0.02], [x + s * 0.75, 2.2, 0.02], [x, 2.25, 0]], flag));
    b.add(panel([[x, 1.62, -0.01], [x + s * 0.75, 1.7, 0.01], [x + s * 0.75, 1.82, 0.01], [x, 1.76, -0.01]], K.PAPER));
  }
  return b.geometry();
}

function kickerMesh(c: Course, k: Course['kickers'][number], material: THREE.ShaderMaterial) {
  // the ramp surface itself (terrain plus the kicker profile), on a fine local grid
  const n = 28, size = 13;
  const s = Math.sin(k.yaw), co = Math.cos(k.yaw);
  const pos: number[] = [], nor: number[] = [], pis: number[] = [];
  const at = (u: number, v: number) => {
    // u across (right), v along (downhill, + past the lip)
    const x = k.x + u * co + v * s, z = k.z + u * s - v * co;
    return [x, c.groundAt(x, z) + 0.02, z];
  };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const u = (j / n - 0.5) * size, v = -9 + (i / n) * size * 0.9;
    const p = at(u, v), e = 0.15;
    const px = at(u + e, v), pz = at(u, v + e);
    const a = new THREE.Vector3(px[0] - p[0], px[1] - p[1], px[2] - p[2]), b = new THREE.Vector3(pz[0] - p[0], pz[1] - p[1], pz[2] - p[2]);
    const nn = b.cross(a).normalize();
    if (nn.y < 0) nn.negate();
    pos.push(...p); nor.push(nn.x, nn.y, nn.z); pis.push(1);
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = i * (n + 1) + j, b2 = a + 1, cc = a + n + 1, d = cc + 1;
    idx.push(a, cc, b2, b2, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPiste', new THREE.Float32BufferAttribute(pis, 1));
  g.setIndex(idx);
  const ramp = new THREE.Mesh(g, material);
  ramp.renderOrder = 1;
  return ramp;
}

function lipMarks(c: Course, k: Course['kickers'][number]) {
  const b = new Builder(), s = Math.sin(k.yaw), co = Math.cos(k.yaw);
  const pt = (u: number, v: number, lift: number) => {
    const x = k.x + u * co + v * s, z = k.z + u * s - v * co;
    return [x, c.groundAt(x, z) + lift, z];
  };
  // an ink stripe along the lip and two carrot-orange marker poles
  for (let u = -k.width; u < k.width; u += 0.5) {
    b.add(panel([pt(u, -0.45, 0.05), pt(u + 0.5, -0.45, 0.05), pt(u + 0.5, -0.05, 0.05), pt(u, -0.05, 0.05)], K.POST));
  }
  for (const side of [-1, 1]) {
    const base = pt(side * (k.width + 0.6), -0.3, -0.1), top = [base[0], base[1] + 1.4, base[2]];
    b.add(tube(base, top, 0.05, K.CARROT, 5));
    b.add(ball(0.11, 0.11, 0.11, 6, 3, K.PAPER), M(top[0], top[1], top[2]));
  }
  return b.geometry();
}

function finishGeometry(c: Course) {
  const z = -c.length, cx = c.centre(z), w = c.halfWidth(z) + 1.5, b = new Builder();
  const yl = c.terrain(cx - w, z), yr = c.terrain(cx + w, z), top = Math.max(yl, yr) + 5;
  b.add(tube([cx - w, yl - 0.3, z], [cx - w, top + 0.4, z], 0.16, K.POST, 6));
  b.add(tube([cx + w, yr - 0.3, z], [cx + w, top + 0.4, z], 0.16, K.POST, 6));
  const cells = Math.round(w * 2 / 0.8);
  for (let i = 0; i < cells; i++) for (let j = 0; j < 2; j++) {
    const x0 = cx - w + i * (2 * w / cells), x1 = x0 + 2 * w / cells, y0 = top - 0.9 + j * 0.6, y1 = y0 + 0.6;
    b.add(panel([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], (i + j) % 2 ? K.INK : K.PAPER));
  }
  // a carrot-orange line in the snow
  for (let x = cx - w; x < cx + w; x += 1) {
    const p = (xx: number, zz: number) => [xx, c.terrain(xx, zz) + 0.04, zz];
    b.add(panel([p(x, z + 0.3), p(x + 1, z + 0.3), p(x + 1, z - 0.3), p(x, z - 0.3)], K.SCARF));
  }
  return b.geometry();
}

function windsockGeometry(c: Course) {
  const b = new Builder(), l = c.launch.pos, x = l[0] - 6, z = l[2] + 3, y = c.terrain(x, z);
  b.add(tube([x, y - 0.3, z], [x, y + 4, z], 0.06, K.POST, 5));
  const wy = Math.atan2(c.wind[0], -c.wind[2]), droop = 1 - Math.min(1, Math.hypot(...c.wind) / 4);
  const sock = new Builder();
  const rr = [[0, 0.32, 0.32], [0.5, 0.27, 0.27], [1.0, 0.22, 0.22], [1.5, 0.18, 0.18], [2.0, 0.14, 0.14]];
  for (let i = 0; i < 4; i++) sock.add(rings([rr[i], rr[i + 1]], 7, i % 2 ? K.PAPER : K.CARROT, 0, false));
  const g = sock.geometry();
  g.applyMatrix4(M(0, 0, 0, -Math.PI / 2 + droop * 1.1, 0, 0));
  g.applyMatrix4(M(x, y + 3.85, z, 0, -wy, 0));
  return [b.geometry(), g];
}

export type Props = {
  group: THREE.Group;
  carrots: THREE.Mesh[]; rings: { plain: THREE.Mesh; next: THREE.Mesh }[]; gates: THREE.Mesh[];
  terrainMats: THREE.ShaderMaterial[];
};

export function buildScene(c: Course, sun: THREE.Vector3): Props {
  const group = new THREE.Group();
  const tm = terrainMaterial(sun), bm = terrainMaterial(sun, true);
  group.add(courseTerrain(c, tm));
  group.add(backdrop(c, bm));
  group.add(forest(c, sun));
  const ink = inkMaterial(sun);
  // carrots: one shared geometry, bobbing and turning in place
  const cg = carrotGeometry();
  const carrots = c.carrots.map(k => {
    const m = new THREE.Mesh(cg, ink);
    m.position.set(k.x, k.y, k.z);
    m.scale.setScalar(k.air ? 1.6 : 1.25);
    group.add(m);
    return m;
  });
  const rings = c.rings.map(r => {
    const plain = new THREE.Mesh(ringGeometry(r.r, false), ink), next = new THREE.Mesh(ringGeometry(r.r, true), ink);
    for (const m of [plain, next]) { m.position.set(r.x, r.y, r.z); group.add(m); }
    next.visible = false;
    return { plain, next };
  });
  const gates = c.gates.map(g => {
    const m = new THREE.Mesh(gateGeometry(g.half, g.side), ink.clone());
    m.position.set(g.x, c.terrain(g.x, g.z), g.z);
    m.rotation.y = -c.heading(g.z);
    group.add(m);
    return m;
  });
  for (const k of c.kickers) {
    group.add(kickerMesh(c, k, tm));
    group.add(new THREE.Mesh(lipMarks(c, k), ink));
  }
  group.add(new THREE.Mesh(finishGeometry(c), ink));
  for (const g of windsockGeometry(c)) group.add(new THREE.Mesh(g, ink));
  // the start: two flags at the summit's edge
  {
    const b = new Builder(), l = c.launch.pos, z = l[2] - 10;
    for (const s of [-1, 1]) {
      const x = l[0] + s * 4, y = c.terrain(x, z);
      b.add(tube([x, y - 0.3, z], [x, y + 2.4, z], 0.05, K.POST, 5));
      b.add(panel([[x, y + 1.5, z], [x - s * 0.9, y + 1.9, z], [x - s * 0.9, y + 1.95, z], [x, y + 2.35, z]], K.CARROT));
    }
    group.add(new THREE.Mesh(b.geometry(), ink));
  }
  return { group, carrots, rings, gates, terrainMats: [tm, bm] };
}
