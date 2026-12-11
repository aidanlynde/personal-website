// Loads the baked /journey assets (see journey-tools/bake.py) and reports real byte progress.

export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number; w: number; h: number };
export type TileName = 'near' | 'horn' | 'far';
export type Vec3 = [number, number, number];

export type Route = {
  camera: { C0: Vec3; vfovDeg: number; aspect: number; pitchDeg: number; rollDeg: number };
  georef: { C0_E: number; C0_N: number; yawDeg_from_north: number; lakeLevel_elev_m: number };
  sunDir: Vec3;
  summit: Vec3;
  lakeAbs: number;
  heightPacking: { offset: number; scale: number };
  tiles: Record<TileName, Rect>;
  tileFiles: Record<TileName, string[]>; // [full, lo?]
  trail: { points: Vec3[]; stops: number[]; stopNames: string[]; stopIndex: number[]; aidan: Vec3 };
  clouds: { file: string; u0: number; v0: number; u1: number; v1: number }[];
  figureSize: [number, number];
  trees: [number, number, number, number][]; // x, y, z, height
};

export type HeightTile = { name: TileName; info: Rect; w: number; h: number; H: Float32Array; sx: number; sz: number };

export type Assets = {
  route: Route;
  tiles: Record<TileName, HeightTile>;
  masks: Record<TileName, ImageBitmap>;
  clouds: ImageBitmap[];
  figure: ImageBitmap;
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
  const ctx = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' } as CanvasRenderingContext2DSettings)!;
  ctx.drawImage(bm, 0, 0);
  const px = ctx.getImageData(0, 0, bm.width, bm.height).data;
  const H = new Float32Array(bm.width * bm.height);
  for (let i = 0; i < H.length; i++) H[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / scale - offset;
  return H;
}

// Approximate sizes (bytes) so the print-run intro can show real progress before content-length is known.
const SIZE_HINT: Record<string, number> = {
  h_near: 620e3, h_horn: 2.43e6, h_horn_lo: 760e3, h_far: 1.86e6, h_far_lo: 510e3,
  m_near: 540e3, m_horn: 520e3, m_far: 980e3,
};

export async function loadAssets(lowTier: boolean, onProgress: (f: number) => void): Promise<Assets> {
  const route: Route = await (await fetch(BASE + 'route.json')).json();
  const names: TileName[] = ['near', 'horn', 'far'];
  const hFile = (n: TileName) => {
    const f = route.tileFiles[n];
    return lowTier && f[1] ? f[1] : f[0];
  };
  const jobs: { url: string; hint: number }[] = [
    ...names.map((n) => ({ url: `h_${hFile(n)}.png`, hint: SIZE_HINT[`h_${hFile(n)}`] ?? 1e6 })),
    ...names.map((n) => ({ url: `m_${n}.png`, hint: SIZE_HINT[`m_${n}`] ?? 5e5 })),
    ...route.clouds.map((c) => ({ url: c.file, hint: 8e4 })),
    { url: 'figure.png', hint: 1e4 },
  ];
  const total = jobs.reduce((a, j) => a + j.hint, 0);
  let got = 0;
  const tick = (n: number) => {
    got += n;
    onProgress(Math.min(0.99, got / total));
  };
  const blobs = await Promise.all(jobs.map((j) => fetchBlob(BASE + j.url, tick)));
  const bms = await Promise.all(blobs.map(bitmap));

  const { offset, scale } = route.heightPacking;
  const tiles = {} as Record<TileName, HeightTile>;
  names.forEach((n, i) => {
    const bm = bms[i];
    const info = route.tiles[n];
    tiles[n] = {
      name: n, info, w: bm.width, h: bm.height, H: decodeHeights(bm, offset, scale),
      sx: (info.maxX - info.minX) / bm.width, sz: (info.maxZ - info.minZ) / bm.height,
    };
  });
  const masks = { near: bms[3], horn: bms[4], far: bms[5] };
  const clouds = bms.slice(6, 6 + route.clouds.length);
  const figure = bms[6 + route.clouds.length];
  onProgress(1);
  return { route, tiles, masks, clouds, figure };
}
