// The journey camera: a TypeScript port of the prototype's camAt() and its projection, plus framing per aspect.
// p is "stop-space" progress: 0 = Lake, 0.25 = Shore, 0.5 = Base, 0.75 = Ridge, 1 = Summit.
import type { Route, Vec3 } from './data';
import { Terrain, sm } from './terrain';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const V = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  len: (a: Vec3) => Math.hypot(a[0], a[1], a[2]),
  norm: (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
  cross: (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
};
export { V };

export type CamState = {
  pos: Vec3; dir: Vec3; up: Vec3; right: Vec3; s: number; ground: number; turn: number;
  frustum: { l: number; r: number; b: number; t: number; near: number; far: number };
};

export class JourneyCamera {
  readonly C0: Vec3;
  readonly F0: Vec3;
  readonly PITCH: number;
  readonly ROLL: number;
  readonly TY: number;
  readonly TX: number;
  readonly LEN: number;
  readonly stopF: number[];
  readonly SUMMIT: Vec3;
  readonly lakeAbs: number;
  private pts: Vec3[];
  private S: Float64Array;
  private sShore: number;
  private sBase: number;
  private sRidge: number;
  /** the village (arc lengths); the camera drops to rooftop height between them */
  readonly sTown0: number;
  readonly sTown1: number;
  /** the Hörnli hut, once the world has placed it (falls back to the trail at the Base stop) */
  hut: Vec3 | null = null;

  constructor(route: Route, private terrain: Terrain, private reduceMotion = false) {
    const c = route.camera;
    this.C0 = c.C0;
    this.PITCH = (c.pitchDeg * Math.PI) / 180;
    this.ROLL = (c.rollDeg * Math.PI) / 180;
    this.TY = Math.tan((c.vfovDeg * Math.PI) / 360);
    this.TX = this.TY * c.aspect;
    this.F0 = [0, Math.sin(this.PITCH), -Math.cos(this.PITCH)];
    this.pts = route.trail.points;
    const NP = this.pts.length;
    this.S = new Float64Array(NP);
    for (let i = 1; i < NP; i++) this.S[i] = this.S[i - 1] + V.len(V.sub(this.pts[i], this.pts[i - 1]));
    this.LEN = this.S[NP - 1];
    this.stopF = route.trail.stops.map(Number);
    this.SUMMIT = route.summit;
    this.lakeAbs = route.lakeAbs;
    this.sShore = this.stopF[1] * this.LEN;
    this.sBase = this.stopF[2] * this.LEN;
    this.sRidge = this.stopF[3] * this.LEN;
    const town = route.trail.town ?? [0.5, 0.5];
    this.sTown0 = town[0] * this.LEN;
    this.sTown1 = town[1] * this.LEN;
  }

  /** 0 away from the hut, 1 at the Base stop: the establishing shot. */
  hutK(s: number) {
    const b = this.sBase;
    return sm(b - 520, b - 120, s) * (1 - sm(b + 40, b + 280, s));
  }

  /** 0 outside the village, 1 inside it, eased over the descent and the climb out. */
  townK(s: number) {
    if (this.sTown1 <= this.sTown0) return 0;
    return sm(this.sTown0 - 650, this.sTown0 + 60, s) * (1 - sm(this.sTown1 - 80, this.sTown1 + 600, s));
  }

  trailAt(s: number): Vec3 {
    s = clamp(s, 0, this.LEN);
    let lo = 0, hi = this.pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.S[m] <= s) lo = m; else hi = m; }
    const t = (s - this.S[lo]) / Math.max(1e-6, this.S[hi] - this.S[lo]);
    return V.lerp(this.pts[lo], this.pts[hi], t);
  }

  private trailSmooth(s: number, w: number): Vec3 {
    let a: Vec3 = [0, 0, 0];
    const K = 7;
    for (let k = -K; k <= K; k++) a = V.add(a, this.trailAt(s + (w * k) / K));
    return V.mul(a, 1 / (2 * K + 1));
  }

  private eyeH(s: number) {
    const { sShore, sBase, sRidge, LEN } = this;
    const cross0 = sShore + 0.08 * (sBase - sShore), cross1 = sBase - 0.12 * (sBase - sShore);
    let h = lerp(1.8, 180, sm(sShore * 0.7, cross0, s));
    h = lerp(h, 8, sm(cross1, sBase, s));
    h = lerp(h, 8, sm(sRidge, LEN, s));
    // low over the roofs of Zermatt
    h = lerp(h, 48, this.townK(s));
    return h;
  }

  /** Arc length at a stop-space progress value. */
  arcAt(p: number) {
    const k = clamp(p, 0, 1) * 4, i = Math.min(3, Math.floor(k)), f0 = k - i, f = lerp(f0, sm(0, 1, f0), 0.35);
    return lerp(this.stopF[i], this.stopF[i + 1], f) * this.LEN;
  }

  /** Progress at an arc length (inverse of arcAt, which is monotonic). */
  pAt(s: number) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (this.arcAt(m) < s) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  /** Altitude above sea level of the trail at progress p (what the elevation counter shows). */
  altitudeAt(p: number) {
    return this.lakeAbs + this.trailAt(this.arcAt(p))[1];
  }

  at(p: number, time: number, aspect: number): CamState {
    const { sShore, sBase, sRidge, LEN, C0, F0, SUMMIT, PITCH } = this;
    const g0 = (x: number, z: number) => this.terrain.groundAt(x, z);
    const s = this.arcAt(p);
    const smW = s < 30 ? 3 : lerp(3, 60, sm(sShore, sShore + 400, s)) * lerp(1, 0.4, sm(sBase - 200, sBase + 200, s));
    const ridgeK = sm(sBase - 150, sBase + 250, s) * (1 - sm(0.93, 1.0, p));
    const upK = sm(sRidge, LEN, s);
    let pos = this.trailSmooth(s - 60 * ridgeK, smW);
    pos[1] += this.eyeH(s);
    if (ridgeK > 0) {
      // follow camera: ~60 m behind the climber on the crest, 30-40 m above, nudged to the open side
      const hk = this.trailSmooth(s, smW), th = V.sub(this.trailAt(s + 30), this.trailAt(s - 30));
      const tl = Math.hypot(th[0], th[2]) || 1, L: Vec3 = [-th[2] / tl, 0, th[0] / tl];
      let gl = 0, gr = 0;
      for (const d of [25, 50, 80]) { gl += g0(pos[0] + L[0] * d, pos[2] + L[2] * d); gr += g0(pos[0] - L[0] * d, pos[2] - L[2] * d); }
      pos = V.add(pos, V.mul(L, 14 * clamp((gr - gl) / 60, -1, 1) * ridgeK));
      pos[1] = lerp(pos[1], Math.max(hk[1] + 32 + 8 * upK, g0(pos[0], pos[2]) + 25), ridgeK);
    }
    const blend0 = 1 - sm(0, 30, s);
    const p0 = this.trailSmooth(0, 3);
    pos = V.add(pos, V.mul(V.sub(C0, [p0[0], p0[1] + this.eyeH(0), p0[2]]), blend0));

    const tk = this.townK(s);
    const la = lerp(lerp(25, 450, sm(sShore, sShore + 600, s)) * lerp(1, 0.25, sm(sBase - 300, sBase, s)), 110, tk);
    const ahead = V.sub(this.trailSmooth(s + la, la * 0.5), this.trailSmooth(Math.max(0, s - la * 0.3), la * 0.5));
    let tan = V.norm(ahead);
    tan[1] *= lerp(0.3, 0.6, sm(sBase, sRidge, s));
    tan = V.norm(tan);
    const toS = V.sub(SUMMIT, pos), dS = V.len(toS);
    const onRidge = sm(sBase - 300, sBase + 200, s);
    const wS = lerp(lerp(0.15, 0.7, sm(sShore, sShore + 1500, s)), 0.75, onRidge) * sm(60, 300, dS);
    let dir = V.norm(V.lerp(tan, V.norm(toS), wS));
    dir = V.norm(V.lerp(dir, F0, blend0 * blend0 * (3 - 2 * blend0)));
    dir = V.norm(V.lerp(F0, dir, sm(0, 45, s)));
    const capPitch = (d: Vec3, cap: number): Vec3 => {
      const hz = Math.hypot(d[0], d[2]) || 1e-6, pit = Math.min(Math.atan2(d[1], hz), cap);
      return [(d[0] / hz) * Math.cos(pit), Math.sin(pit), (d[2] / hz) * Math.cos(pit)];
    };
    dir = capPitch(dir, Math.max(PITCH + 0.01, lerp(0.16, 0.42, onRidge)));
    {
      const rk2 = sm(sBase - 150, sBase + 250, s) * (1 - sm(0.93, 1.0, p));
      if (rk2 > 0) {
        const tgt = V.lerp(this.trailAt(s + 60), this.trailAt(s + 250), 0.5);
        dir = V.norm(V.lerp(dir, V.norm(V.sub(tgt, pos)), rk2));
      }
    }
    // the hut: pull back down the ridge and a little to the side, the hut low in frame and the peak above it
    const hk = this.hutK(s);
    if (hk > 0) {
      const H = this.hut ?? this.trailAt(sBase);
      const away = V.norm([H[0] - SUMMIT[0], 0, H[2] - SUMMIT[2]]), side: Vec3 = [-away[2], 0, away[0]];
      const vp = V.add(V.add(H, V.mul(away, 290)), V.mul(side, 70));
      vp[1] = Math.max(H[1] + 48, g0(vp[0], vp[2]) + 20);
      const e = hk * hk * (3 - 2 * hk);
      pos = V.lerp(pos, vp, e);
      dir = V.norm(V.lerp(dir, V.norm(V.sub(V.lerp(H, SUMMIT, 0.085), pos)), e));
    }
    dir = capPitch(dir, lerp(0.3, 0.05, sm(0.9, 0.97, p)));
    const turn = sm(0.93, 1.0, p);
    if (turn > 0) {
      const yaw = Math.atan2(C0[2] - SUMMIT[2], C0[0] - SUMMIT[0]) + (this.reduceMotion ? 0 : Math.sin(time * 0.05) * 0.35 * turn);
      dir = V.norm(V.lerp(dir, V.norm([Math.cos(yaw), -0.2, Math.sin(yaw)]), turn));
    }
    let g = -1e9;
    for (const [ox, oz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) g = Math.max(g, g0(pos[0] + ox, pos[2] + oz));
    pos[1] += 25 * turn;
    const clr = lerp(1.2, 4, sm(sShore, sShore + 300, s));
    if (pos[1] < g + clr && s > 2) pos[1] = g + clr;
    if (s > 30) for (const d of [6, 12, 24, 48]) {
      const q = V.add(pos, V.mul(dir, d)), gq = g0(q[0], q[2]) + 2;
      if (q[1] < gq) pos[1] += gq - q[1];
    }

    // basis with the photo's roll fading out over the first 45 m
    const roll = this.ROLL * (1 - sm(0, 45, s));
    const f = V.norm(dir);
    let r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f);
    if (roll) {
      const c = Math.cos(roll), sn = Math.sin(roll), r2 = V.add(V.mul(r, c), V.mul(u, sn));
      u = V.add(V.mul(r, -sn), V.mul(u, c)); r = r2;
    }
    return { pos, dir: f, up: u, right: r, s, ground: g, turn, frustum: this.frustum(aspect, s, pos[1] - g) };
  }

  /**
   * Frame 0 is the photo's lens. Wider screens keep the photo's horizontal field and crop the sky/foreground
   * (centred a little low, as the prototype did). Taller screens keep the vertical field and shift the lens
   * sideways so the summit stays composed instead of falling off the right edge. Both ease into a travel lens.
   */
  frustum(A: number, s: number, above: number) {
    const { TX, TY } = this;
    const ASPECT = TX / TY;
    let tx0: number, ty0: number, yc0 = 0, xc0 = 0;
    if (A <= ASPECT) {
      ty0 = TY; tx0 = TY * A;
      const summitX = (0.7184 - 0.5) * 2 * TX; // photo anchor
      xc0 = clamp(summitX - (0.64 - 0.5) * 2 * tx0, -(TX - tx0), TX - tx0);
    } else {
      tx0 = TX; ty0 = TX / A;
      yc0 = clamp((0.5 - 0.47) * 2 * TY, -(TY - ty0), TY - ty0);
    }
    const m = sm(0, Math.max(60, this.sShore * 0.8), s);
    const ty = lerp(ty0, Math.max(ty0, A > 1 ? 0.4 : ty0), m), tx = ty * A;
    const yc = lerp(yc0, 0, m), xc = lerp(xc0, 0, m);
    const near = clamp(above * 0.4, 0.5, 30);
    return { l: (xc - tx) * near, r: (xc + tx) * near, b: (yc - ty) * near, t: (yc + ty) * near, near, far: 90000 };
  }
}
