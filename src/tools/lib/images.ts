// Reading and writing pictures with the browser's own codecs, plus HEIC, which most browsers can't open.
import { Say } from './files';

export type Pic = { source: CanvasImageSource; w: number; h: number; close: () => void };
export type Kind = 'image/jpeg' | 'image/png' | 'image/webp';
export const EXT: Record<Kind, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const IMAGES = 'image/*,.heic,.heif';

const bitmap = async (blob: Blob): Promise<Pic> => {
  const b = await createImageBitmap(blob, { imageOrientation: 'from-image' as ImageOrientation });
  return { source: b, w: b.width, h: b.height, close: () => b.close() };
};
const tag = (blob: Blob) => new Promise<Pic>((done, fail) => {
  const url = URL.createObjectURL(blob), img = new Image();
  img.onload = () => {
    // an SVG may have no size of its own
    const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
    done({ source: img, w, h, close: () => URL.revokeObjectURL(url) });
  };
  img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('not a picture')); };
  img.src = url;
});
async function heic(file: Blob) {
  const at = new TextDecoder('latin1').decode(await file.slice(4, 32).arrayBuffer());
  return at.startsWith('ftyp') && /hei[cxms]|hev[cx]|mif1|msf1/.test(at) && !at.includes('avif');
}

export async function readPic(file: File): Promise<Pic> {
  try { return await bitmap(file); } catch { /* not a format this browser reads that way */ }
  try { return await tag(file); } catch { /* nor that one */ }
  if (await heic(file)) {
    const { heicTo } = await import('heic-to');
    try { return await heicTo({ blob: file, type: 'bitmap' }).then((b) => ({ source: b, w: b.width, h: b.height, close: () => b.close() })); } catch { /* damaged */ }
  }
  throw new Say(`I couldn’t open ${file.name}. It may be damaged, or not a picture.`);
}

/** Safari on an iPhone draws nothing at all on a canvas with more pixels than this. */
const MOST = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) ? 16.7e6 : 200e6;

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  return [c, x];
}
export const free = (c: HTMLCanvasElement) => { c.width = c.height = 0; };

/** The picture at a size, on white if the format has no transparency. Halves its way down, which keeps detail. */
export function draw(pic: Pic, side = Infinity, white = false) {
  const k = Math.min(1, side / Math.max(pic.w, pic.h), Math.sqrt(MOST / (pic.w * pic.h)));
  const w = Math.max(1, Math.round(pic.w * k)), h = Math.max(1, Math.round(pic.h * k));
  let from = pic.source, fw = pic.w, fh = pic.h, last: HTMLCanvasElement | null = null;
  while (fw / 2 > w * 1.01 && (fw * fh) / 4 < MOST) {
    const [c, x] = canvas(fw / 2, fh / 2);
    x.drawImage(from, 0, 0, c.width, c.height);
    if (last) free(last);
    from = last = c; fw = c.width; fh = c.height;
  }
  const [c, x] = canvas(w, h);
  if (white) { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); }
  x.drawImage(from, 0, 0, w, h);
  if (last) free(last);
  return c;
}

export const toBlob = (c: HTMLCanvasElement, type: Kind, quality = 0.92) => new Promise<Blob>((done, fail) =>
  c.toBlob((b) => {
    if (!b) fail(new Say('This picture is too large for this browser.'));
    // a browser that can't write a format quietly writes PNG
    else if (b.type !== type) fail(new Say(`This browser can’t make ${EXT[type].toUpperCase()} files. Choose JPG or PNG.`));
    else done(b);
  }, type, quality));

/** The best quality that fits in so many bytes, giving up size only when quality alone won't do it. */
export async function fit(pic: Pic, type: 'image/jpeg' | 'image/webp', limit: number, side = Infinity) {
  let longest = Math.min(side, Math.max(pic.w, pic.h));
  for (let tries = 0; tries < 12; tries++) {
    const c = draw(pic, longest, type === 'image/jpeg');
    let lo = 0.4, hi = 0.95, best: Blob | null = null;
    const top = await toBlob(c, type, hi);
    if (top.size <= limit) { free(c); return top; }
    for (let i = 0; i < 6; i++) {
      const q = (lo + hi) / 2, b = await toBlob(c, type, q);
      if (b.size <= limit) { best = b; lo = q; } else hi = q;
    }
    const small = best ?? await toBlob(c, type, 0.4);
    free(c);
    if (small.size <= limit) return small;
    longest = Math.max(16, longest * Math.min(0.85, Math.sqrt(limit / small.size) * 0.98));
  }
  throw new Say('I couldn’t get this picture that small.');
}

/** Mark a JPEG as 300 dots an inch, so it prints at its real size. */
export async function at300(jpeg: Blob) {
  const b = new Uint8Array(await jpeg.arrayBuffer());
  if (b[6] === 0x4a && b[7] === 0x46) { b[13] = 1; b[14] = b[16] = 1; b[15] = b[17] = 44; }
  return new Blob([b], { type: 'image/jpeg' });
}
