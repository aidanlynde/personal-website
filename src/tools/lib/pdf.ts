// PDFs: Mozilla's PDF.js draws them (served from public/vendor, loaded when a tool needs it) and pdf-lib writes them.
import type { PDFDocument } from 'pdf-lib';
import { Say, stem } from './files';
import { canvas, draw, free, readPic, toBlob, type Kind } from './images';

type Viewport = { width: number; height: number; rotation: number; convertToPdfPoint: (x: number, y: number) => [number, number] };
type Page = { getViewport: (o: { scale: number }) => Viewport; render: (o: object) => { promise: Promise<void> }; cleanup: () => void };
export type Shown = { numPages: number; getPage: (n: number) => Promise<Page>; destroy: () => Promise<void> };

const AT = '/vendor/pdfjs-4.10.38/';
let lib: Promise<any> | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
const locked = (name: string) => new Say(`${name} is locked with a password. Unlock it first with the “Lock a PDF” tool, then try again.`);

/** The reader and its worker, both kept in memory so that they're there without a connection. */
export function reader() {
  lib ??= Promise.all([import(/* webpackIgnore: true */ `${location.origin}${AT}pdf.min.mjs`), fetch(`${AT}pdf.worker.min.mjs`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })])
    .then(([m, worker]) => { m.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' })); return m; });
  return lib.catch(() => { lib = null; throw new Say('The PDF reader didn’t load. Check your connection and try again.'); });
}
/** Open a PDF for looking at. */
export async function show(file: File): Promise<Shown> {
  const pdfjs = await reader();
  try {
    return await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: `${AT}cmaps/`, cMapPacked: true, standardFontDataUrl: `${AT}standard_fonts/`, isEvalSupported: false }).promise;
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw locked(file.name);
    throw new Say(`I couldn’t open ${file.name}. It may be damaged, or not a PDF.`);
  }
}

/** Open a PDF for changing. */
export async function edit(file: File): Promise<PDFDocument> {
  const { PDFDocument } = await import('pdf-lib');
  try { return await PDFDocument.load(await file.arrayBuffer()); } catch (e) {
    if (/encrypted/i.test((e as Error).message)) throw locked(file.name);
    throw new Say(`I couldn’t open ${file.name}. It may be damaged, or not a PDF.`);
  }
}

/** Draw a page (numbered from 1) so many pixels to the inch, or so many pixels wide. */
export async function paint(doc: Shown, n: number, size: { dpi: number } | { wide: number }) {
  const page = await doc.getPage(n), one = page.getViewport({ scale: 1 });
  let scale = 'dpi' in size ? size.dpi / 72 : size.wide / one.width;
  scale = Math.min(scale, Math.sqrt(16e6 / (one.width * one.height)));
  const view = page.getViewport({ scale }), [c, x] = canvas(view.width, view.height);
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: x, viewport: view }).promise;
  page.cleanup();
  return { canvas: c, inches: [one.width / 72, one.height / 72] as const };
}
export async function thumb(doc: Shown, n: number, wide: number) {
  const { canvas: c } = await paint(doc, n, { wide }), ratio = c.width / c.height;
  const url = URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.8));
  free(c);
  return { url, ratio };
}

export const PAPER = { photo: null, letter: [612, 792], a4: [595.28, 841.89] } as const;
/** Add a picture as a page: the page the picture's own shape, or the picture centred on a sheet of paper. */
export async function addPhoto(doc: PDFDocument, file: File, paper: keyof typeof PAPER = 'photo', margin = 0) {
  const pic = await readPic(file);
  const kind: Kind = file.type === 'image/png' && pic.w * pic.h < 4e6 ? 'image/png' : 'image/jpeg';
  const c = draw(pic, 3000, kind === 'image/jpeg'), data = await (await toBlob(c, kind, 0.88)).arrayBuffer();
  const image = kind === 'image/png' ? await doc.embedPng(data) : await doc.embedJpg(data), ratio = c.width / c.height;
  pic.close(); free(c);
  const sheet = PAPER[paper];
  // on its own, a picture's long side is 11 inches
  let [w, h] = sheet ? (ratio > 1 ? [sheet[1], sheet[0]] : [sheet[0], sheet[1]]) : ratio > 1 ? [792, 792 / ratio] : [792 * ratio, 792];
  if (!sheet) { w += 2 * margin; h += 2 * margin; }
  const k = Math.min((w - 2 * margin) / ratio, h - 2 * margin), iw = k * ratio, ih = k;
  doc.addPage([w, h]).drawImage(image, { x: (w - iw) / 2, y: (h - ih) / 2, width: iw, height: ih });
}

export const write = async (doc: PDFDocument, name: string) => ({ name: `${stem(name)}.pdf`, blob: new Blob([await doc.save()], { type: 'application/pdf' }) });
