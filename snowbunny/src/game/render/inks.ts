// Ink classes for faces of the bunny and the props. Each class prints lit or shaded plates (sage, pine, slate, ink
// coverage; a fraction prints a lighter tint) plus a spot (carrot) coverage. Only four inks, the paper and the spot.
import * as THREE from 'three';
import { AV_FRAG, AV_VERT, INKS_N } from './shaders';

export const K = {
  FUR: 0, JACKET: 1, TRIM: 2, PANTS: 3, INK: 4, SCARF: 5, EAR: 6, NOSE: 7, LENS: 8, SKI: 9, POLE: 10,
  WING: 11, STRIPE: 12, UNDER: 13, CARROT: 14, LEAF: 15, FLAG_A: 16, FLAG_B: 17, PAPER: 18, POST: 19, RING: 20,
  RING_NEXT: 21, SLATE: 22, PINE: 23,
} as const;

type P4 = [number, number, number, number];
type Entry = [lit: P4, shade: P4, spot?: number];

const SLATE: Entry = [[0, 0, 0.92, 0], [0, 0, 1, 0.42]];
const PAPER: Entry = [[0, 0, 0, 0], [0, 0, 0.42, 0.04]];
const FUR: Entry = [[0, 0, 0, 0.03], [0, 0, 0.36, 0.08]];
const DARK: Entry = [[0, 0, 0.12, 0.74], [0, 0, 0.3, 0.92]];
const SAGE: Entry = [[1, 0, 0, 0], [1, 0, 0.6, 0.1]];
const INK: Entry = [[0, 0, 0, 0.86], [0, 0, 0.2, 1]];
const PINE: Entry = [[0, 0.9, 0, 0.04], [0, 1, 0.55, 0.26]];
const SPOT: Entry = [[0, 0, 0, 0], [0, 0, 0.2, 0.12], 1];

function table(): Entry[] {
  const t: Entry[] = [];
  t[K.FUR] = FUR;
  t[K.JACKET] = SLATE;
  t[K.TRIM] = PAPER;
  t[K.PANTS] = DARK;
  t[K.INK] = INK;
  t[K.SCARF] = SPOT;
  t[K.EAR] = [[0, 0, 0, 0], [0, 0, 0.2, 0.06], 0.42];   // a peachy tint of the spot inside the ears
  t[K.NOSE] = [[0, 0, 0, 0.2], [0, 0, 0.1, 0.35], 0.9];
  t[K.LENS] = [[0, 0, 0.9, 0.2], [0, 0, 1, 0.5]];
  t[K.SKI] = SAGE;
  t[K.POLE] = INK;
  t[K.WING] = SLATE;
  t[K.STRIPE] = SPOT;
  t[K.UNDER] = [[0.9, 0, 0.15, 0], [1, 0, 0.55, 0.08]];
  t[K.CARROT] = SPOT;
  t[K.LEAF] = PINE;
  t[K.FLAG_A] = SLATE;
  t[K.FLAG_B] = PINE;
  t[K.PAPER] = PAPER;
  t[K.POST] = INK;
  t[K.RING] = [[0, 0, 0.85, 0.1], [0, 0, 1, 0.45]];
  t[K.RING_NEXT] = SPOT;
  t[K.SLATE] = SLATE;
  t[K.PINE] = PINE;
  return t;
}

export type Palette = { uLit: { value: THREE.Vector4[] }; uShade: { value: THREE.Vector4[] }; uSpot: { value: number[] } };

export function palette(): Palette {
  const t = table();
  const p: Palette = {
    uLit: { value: Array.from({ length: INKS_N }, () => new THREE.Vector4()) },
    uShade: { value: Array.from({ length: INKS_N }, () => new THREE.Vector4()) },
    uSpot: { value: new Array(INKS_N).fill(0) },
  };
  t.forEach(([l, s, spot = 0], i) => { p.uLit.value[i].set(...l); p.uShade.value[i].set(...s); p.uSpot.value[i] = spot; });
  return p;
}

const shared = palette();

/** a material for ink-class geometry; `fade` dims it (taken carrots, passed gates) */
export function inkMaterial(sun: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: AV_VERT, fragmentShader: AV_FRAG,
    uniforms: { uSun: { value: sun }, uFade: { value: 1 }, ...shared },
  });
}
export const sharedPalette = shared;
export const maxBlend = { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, depthWrite: false } as const;
