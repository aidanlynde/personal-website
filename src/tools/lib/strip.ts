// Take the hidden information out of a photo without touching the picture itself.
import { Say } from './files';

const join = (parts: Uint8Array[]) => new Blob(parts);
const text = (d: Uint8Array, at: number, n: number) => String.fromCharCode.apply(null, Array.from(d.subarray(at, at + n)));
/** all that's kept: which way up the picture goes */
const upright = (turn: number) => new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]);

function jpeg(d: Uint8Array, turn: number) {
  const out = [d.subarray(0, 2)];
  if (turn > 1 && turn < 9) out.push(upright(turn));
  let i = 2;
  while (i < d.length - 1) {
    if (d[i] !== 0xff) throw new Error('lost');
    const m = d[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd9) { out.push(d.subarray(i, i + 2)); return join(out); } // whatever comes after the end goes too, such as a live photo's video
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { out.push(d.subarray(i, i + 2)); i += 2; continue; }
    let end = i + 2 + ((d[i + 2] << 8) | d[i + 3]);
    const colour = (m === 0xe2 && text(d, i + 4, 11) === 'ICC_PROFILE') || (m === 0xee && text(d, i + 4, 5) === 'Adobe') || (m === 0xe0 && text(d, i + 4, 4) === 'JFIF');
    const keep = m !== 0xfe && (m < 0xe0 || m > 0xef || colour);
    if (m === 0xda) while (end < d.length - 1 && !(d[end] === 0xff && d[end + 1] !== 0 && d[end + 1] !== 0xff && !(d[end + 1] >= 0xd0 && d[end + 1] <= 0xd7))) end++;
    if (keep) out.push(d.subarray(i, end));
    i = end;
  }
  out.push(new Uint8Array([0xff, 0xd9]));
  return join(out);
}
function png(d: Uint8Array) {
  const out = [d.subarray(0, 8)], v = new DataView(d.buffer, d.byteOffset, d.byteLength), KEEP = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT'];
  for (let i = 8; i + 12 <= d.length;) { const end = i + 12 + v.getUint32(i), type = text(d, i + 4, 4); if (KEEP.includes(type)) out.push(d.subarray(i, end)); i = end; if (type === 'IEND') break; }
  return join(out);
}
function webp(d: Uint8Array) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), out: Uint8Array[] = []; let size = 4;
  for (let i = 12; i + 8 <= d.length;) {
    const n = v.getUint32(i + 4, true), type = text(d, i, 4), part = d.slice(i, i + 8 + n + (n % 2));
    if (type === 'VP8X') part[8] &= ~0x0c; // no longer says it has any
    if (['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP'].includes(type)) { out.push(part); size += part.length; }
    i += 8 + n + (n % 2);
  }
  const head = d.slice(0, 12); new DataView(head.buffer).setUint32(4, size, true);
  return join([head, ...out]);
}
/** The camera's own record, wherever a file keeps it: some kinds of picture the reader doesn't look into. */
export function record(d: Uint8Array): Uint8Array | null {
  for (let i = 0; i + 8 < d.length; i++) {
    const big = d[i] === 0x4d && d[i + 1] === 0x4d && d[i + 2] === 0 && d[i + 3] === 42, small = d[i] === 0x49 && d[i + 1] === 0x49 && d[i + 2] === 42 && d[i + 3] === 0;
    if ((big || small) && (text(d, i - 6, 4) === 'Exif' || text(d, i - 8, 4) === 'EXIF' || text(d, i - 4, 4) === 'eXIf')) return d.slice(i);
  }
  return null;
}
/** the notes a PNG carries in plain words */
export function notes(d: Uint8Array): [string, string][] {
  if (text(d, 1, 3) !== 'PNG') return [];
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), out: [string, string][] = [];
  for (let i = 8; i + 12 <= d.length;) {
    const n = v.getUint32(i), type = text(d, i + 4, 4);
    if (type === 'tEXt' || type === 'iTXt') { const [k, ...rest] = new TextDecoder().decode(d.subarray(i + 8, i + 8 + n)).split('\0'); out.push([k, rest.filter(Boolean).pop()?.slice(0, 300) ?? '']); }
    i += 12 + n;
  }
  return out;
}
/** null when it's a kind that has to be saved afresh instead */
export function strip(d: Uint8Array, turn: number): Blob | null {
  const [type, out] = d[0] === 0xff && d[1] === 0xd8 ? ['image/jpeg', () => jpeg(d, turn)] as const : text(d, 1, 3) === 'PNG' ? ['image/png', () => png(d)] as const : text(d, 0, 4) === 'RIFF' && text(d, 8, 4) === 'WEBP' ? ['image/webp', () => webp(d)] as const : [null, null];
  if (!out) return null;
  try { return new Blob([out()], { type }); } catch { throw new Say('This picture is damaged, so I can’t clean it.'); }
}
