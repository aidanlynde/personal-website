// Ink classes for the avatar's faces. Each face carries one class; the shader prints the class's lit or shaded plates
// (sage, pine, slate, ink coverage; a fraction prints a lighter tint of that ink). Only four inks and the paper exist,
// so the player stands out by combination: a solid slate jacket with a paper band, ink trousers, a sage helmet.
// That reads against sage meadow, pine forest, slate shade and white snow alike, and is nothing like the world's
// solid-ink people sprites.
import * as THREE from 'three';
import { INKS_N } from './shaders';

export const K = {
  JACKET: 0, TRIM: 1, PANTS: 2, SKIN: 3, LEGS: 4, HELMET: 5, INK: 6, PACK: 7, GLOVE: 8, FRAME: 9,
  METAL: 10, SKI: 11, WING: 12, STRIPE: 13, UNDER: 14, CABIN: 15, SOCK: 16, LENS: 17, PAPER: 18, HAIR: 19,
} as const;

type P4 = [number, number, number, number];
type Entry = [lit: P4, shade: P4];

const SLATE: Entry = [[0, 0, 0.92, 0], [0, 0, 1, 0.42]];
const PAPER: Entry = [[0, 0, 0, 0], [0, 0, 0.42, 0.04]];
const DARK: Entry = [[0, 0, 0.12, 0.74], [0, 0, 0.3, 0.92]];
const SKIN: Entry = [[0, 0, 0, 0.1], [0, 0, 0.34, 0.16]];
const SAGE: Entry = [[1, 0, 0, 0], [1, 0, 0.6, 0.1]];
const INK: Entry = [[0, 0, 0, 0.86], [0, 0, 0.2, 1]];
const PINE: Entry = [[0, 0.9, 0, 0.04], [0, 1, 0.55, 0.26]];

function table(winter: boolean, partner: boolean): Entry[] {
  const t: Entry[] = [];
  t[K.JACKET] = partner ? PINE : SLATE;
  t[K.TRIM] = partner ? SAGE : PAPER;
  t[K.PANTS] = DARK;
  t[K.SKIN] = SKIN;
  t[K.LEGS] = winter ? DARK : SKIN;                       // shorts in summer, ski trousers in winter
  t[K.HELMET] = partner ? PAPER : SAGE;
  t[K.INK] = INK;
  t[K.PACK] = PINE;
  t[K.GLOVE] = winter ? INK : SKIN;
  t[K.FRAME] = [[0, 0, 0, 0.05], [0, 0, 0.45, 0.12]];       // a paper-white frame, slate in its shade
  t[K.METAL] = [[0, 0, 0.25, 0.4], [0, 0, 0.45, 0.62]];
  t[K.SKI] = SAGE;
  t[K.WING] = SLATE;
  t[K.STRIPE] = PAPER;
  t[K.UNDER] = [[0.9, 0, 0.15, 0], [1, 0, 0.55, 0.08]];
  t[K.CABIN] = [[0, 0, 0.55, 0.3], [0, 0, 0.75, 0.55]];
  t[K.SOCK] = winter ? DARK : PAPER;
  t[K.LENS] = [[0, 0, 0.9, 0.2], [0, 0, 1, 0.5]];             // slate lens: goggles, not a black band
  t[K.PAPER] = PAPER;
  t[K.HAIR] = INK;
  return t;
}

export type Palette = { uLit: { value: THREE.Vector4[] }; uShade: { value: THREE.Vector4[] } };

export function palette(): Palette {
  const v = () => Array.from({ length: INKS_N }, () => new THREE.Vector4());
  return { uLit: { value: v() }, uShade: { value: v() } };
}

/** Fill a palette's uniforms for the season (and the rope partner's colours). */
export function setPalette(p: Palette, winter: boolean, partner = false) {
  const t = table(winter, partner);
  t.forEach(([l, s], i) => { p.uLit.value[i].set(...l); p.uShade.value[i].set(...s); });
}
