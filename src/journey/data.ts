// Loads the baked /journey assets (see journey-tools/bake.py) in two stages, reporting real byte progress:
//   stage 1: everything frame 0 needs (route, near + far terrain, clouds, figure)
//   stage 2: the high-resolution tile around the peak ("horn") and the coarse outer ring out to the horizon,
//            streamed behind the print-run intro

export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number; w: number; h: number };
export type TileName = 'near' | 'horn' | 'far' | 'outer';
import type { Osm } from './osm';
export type Vec3 = [number, number, number];

export type Route = {
  camera: { C0: Vec3; vfovDeg: number; aspect: number; pitchDeg: number; rollDeg: number };
  georef: { C0_E: number; C0_N: number; yawDeg_from_north: number; lakeLevel_elev_m: number };
  sunDir: Vec3;
  summit: Vec3;
  lakeAbs: number;
  heightPacking: { offset: number; scale: number };
  tilePacking?: Partial<Record<TileName, { offset: number; scale: number }>>;
  tiles: Record<TileName, Rect>;
  tileFiles: Record<TileName, string[]>; // [full, lo?]
  trail: {
    points: Vec3[]; stops: number[]; stopNames: string[]; stopIndex: number[]; aidan: Vec3;
    /** set at runtime by rerouteThroughTown: where the village starts and ends, as arc fractions */
    town?: [number, number];
  };
  clouds: { file: string; u0: number; v0: number; u1: number; v1: number }[];
  figureSize: [number, number];
  trees: [number, number, number, number][]; // x, y, z, height
};

export type HeightTile = { name: TileName; info: Rect; w: number; h: number; H: Float32Array; sx: number; sz: number };
export type TileData = { tile: HeightTile; mask: ImageBitmap };

export type Assets = {
  route: Route;
  near: TileData;
  far: TileData;
  clouds: ImageBitmap[];
  figure: ImageBitmap;
  /** real places from OpenStreetMap (osm.ts); absent if the file failed to load */
  osm: Osm | null;
};

const BASE = '/journey/';

async function fetchBlob(url: string, onBytes: (n: number) => void): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`${url}: ${r.status}`);
  const reader = r.body.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes(value.byteLength);
  }
  return new Blob(parts as BlobPart[], { type: r.headers.get('content-type') ?? '' });
}

// Exact bytes, no colour management and no premultiplication: these images are data, not pictures.
const bitmap = (b: Blob) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });

function decodeHeights(bm: ImageBitmap, offset: number, scale: number): Float32Array {
  const c = document.createElement('canvas');
  c.width = bm.width;
  c.height = bm.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bm, 0, 0);
  const px = ctx.getImageData(0, 0, bm.width, bm.height).data;
  const H = new Float32Array(bm.width * bm.height);
  for (let i = 0; i < H.length; i++) H[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / scale - offset;
  return H;
}

// Approximate sizes (bytes) so progress is meaningful from the first byte.
const SIZE_HINT: Record<string, number> = {
  'h_near.png': 620e3, 'h_horn.png': 2.43e6, 'h_horn_lo.png': 760e3, 'h_far.png': 1.86e6, 'h_far_lo.png': 510e3,
  'm_near.png': 540e3, 'm_horn.png': 520e3, 'm_far.png': 980e3, 'figure.png': 1e4,
  'h_outer.png': 380e3, 'm_outer.png': 210e3,
};

/** Fetches files in parallel; progress is bytes received over the expected total. */
async function fetchAll(files: string[], onProgress: (f: number) => void) {
  const total = files.reduce((a, f) => a + (SIZE_HINT[f] ?? 8e4), 0);
  let got = 0;
  const blobs = await Promise.all(files.map((f) => fetchBlob(BASE + f, (n) => { got += n; onProgress(Math.min(0.99, got / total)); })));
  const bms = await Promise.all(blobs.map(bitmap));
  onProgress(1);
  return bms;
}

function tileFrom(route: Route, n: TileName, h: ImageBitmap): HeightTile {
  const info = route.tiles[n];
  const { offset, scale } = route.tilePacking?.[n] ?? route.heightPacking;
  return {
    name: n, info, w: h.width, h: h.height, H: decodeHeights(h, offset, scale),
    sx: (info.maxX - info.minX) / h.width, sz: (info.maxZ - info.minZ) / h.height,
  };
}

const heightFile = (route: Route, n: TileName, low: boolean) => {
  const f = route.tileFiles[n];
  return `h_${low && f[1] ? f[1] : f[0]}.png`;
};

export async function loadRoute(): Promise<Route> {
  const r = await fetch(BASE + 'route.json');
  if (!r.ok) throw new Error(`route.json: ${r.status}`);
  return r.json();
}

export async function loadOsm(): Promise<Osm | null> {
  try {
    const r = await fetch(BASE + 'osm.json');
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export async function loadStage1(route: Route, low: boolean, onProgress: (f: number) => void): Promise<Assets> {
  const osmP = loadOsm();
  const files = [
    heightFile(route, 'near', low), 'm_near.png', heightFile(route, 'far', low), 'm_far.png',
    ...route.clouds.map((c) => c.file), 'figure.png',
  ];
  const bms = await fetchAll(files, onProgress);
  return {
    route,
    near: { tile: tileFrom(route, 'near', bms[0]), mask: bms[1] },
    far: { tile: tileFrom(route, 'far', bms[2]), mask: bms[3] },
    clouds: bms.slice(4, 4 + route.clouds.length),
    figure: bms[4 + route.clouds.length],
    osm: await osmP,
  };
}

export type Stage2 = { horn: TileData; outer: TileData | null };

export async function loadStage2(route: Route, low: boolean, onProgress: (f: number) => void): Promise<Stage2> {
  const files = [heightFile(route, 'horn', low), 'm_horn.png'];
  if (route.tiles.outer) files.push(heightFile(route, 'outer', low), 'm_outer.png');
  const [h, m, ho, mo] = await fetchAll(files, onProgress);
  return {
    horn: { tile: tileFrom(route, 'horn', h), mask: m },
    outer: ho ? { tile: tileFrom(route, 'outer', ho), mask: mo } : null,
  };
}
