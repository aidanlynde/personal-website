'use client';
// Smaller PDFs. First by re-saving the pictures inside, which leaves the text as text; if that isn't enough, by
// turning whole pages into pictures.
import type { PDFName as PDFNameType, PDFRawStream } from 'pdf-lib';
import { useState } from 'react';
import { breathe, Say, stem, type Made } from '../lib/files';
import { canvas, free, toBlob } from '../lib/images';
import { edit, paint, show } from '../lib/pdf';
import { Drop, Pick, Results, Status, useJob } from '../ui';
import styles from '../tools.module.css';

type Level = 'light' | 'medium' | 'strong';
const HOW: Record<Level, { side: number; q: number }> = { light: { side: 2200, q: 0.8 }, medium: { side: 1500, q: 0.65 }, strong: { side: 1000, q: 0.45 } };

async function pictures(file: File, level: Level, say: (t: string) => void) {
  const { PDFName, PDFNumber, PDFRawStream: Raw, PDFArray, decodePDFRawStream } = await import('pdf-lib');
  const doc = await edit(file), { side, q } = HOW[level], name = (v: string) => PDFName.of(v);
  const all = doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof Raw && o.dict.get(name('Subtype')) === name('Image'));
  let n = 0;
  for (const [ref, o] of all) {
    say(`Shrinking picture ${++n} of ${all.length}`);
    const stream = o as PDFRawStream, d = stream.dict;
    // the last filter says how the picture is stored; any before it only wrap it up
    const filters = d.lookup(name('Filter')), many = filters instanceof PDFArray ? filters.asArray().map((_, i) => filters.lookup(i)) : [filters], filter = many[many.length - 1];
    const unwrapped = () => {
      if (many.length < 2) return stream.contents;
      const outer = d.clone(doc.context); outer.set(name('Filter'), doc.context.obj(many.slice(0, -1) as PDFNameType[]));
      return decodePDFRawStream(Raw.of(outer, stream.contents)).decode();
    };
    const space = d.lookup(name('ColorSpace'));
    let parts = space === name('DeviceRGB') ? 3 : space === name('DeviceGray') ? 1 : 0;
    if (space instanceof PDFArray && space.lookup(0) === name('ICCBased')) { const icc = space.lookup(1); if (icc instanceof Raw) parts = Number(icc.dict.lookup(name('N'))?.toString()); }
    // leave alone what would lose its colours or its transparency
    if ((parts !== 1 && parts !== 3) || d.has(name('Decode')) || d.has(name('ImageMask')) || d.lookup(name('Mask')) instanceof PDFArray) continue;
    const w = Number(d.lookup(name('Width'))?.toString()), h = Number(d.lookup(name('Height'))?.toString());
    if (!(w * h > 10000)) continue;
    let bmp: ImageBitmap;
    try {
      if (filter === name('DCTDecode')) bmp = await createImageBitmap(new Blob([unwrapped()], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' });
      else if (filter === name('FlateDecode') && !d.has(name('DecodeParms')) && d.lookup(name('BitsPerComponent'))?.toString() === '8') {
        const raw = decodePDFRawStream(stream).decode(), px = new Uint8ClampedArray(w * h * 4);
        if (raw.length < w * h * parts) continue;
        for (let i = 0, a = 0; i < px.length; i += 4, a += parts) { px[i] = raw[a]; px[i + 1] = raw[a + (parts > 1 ? 1 : 0)]; px[i + 2] = raw[a + (parts > 1 ? 2 : 0)]; px[i + 3] = 255; }
        bmp = await createImageBitmap(new ImageData(px, w, h));
      } else continue;
    } catch { continue; }
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), [c, x] = canvas(bmp.width * k, bmp.height * k);
    x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    const data = new Uint8Array(await (await toBlob(c, 'image/jpeg', q)).arrayBuffer());
    if (data.length < stream.contents.length * 0.95) {
      const next = d.clone(doc.context);
      next.set(name('Width'), PDFNumber.of(c.width)); next.set(name('Height'), PDFNumber.of(c.height));
      next.set(name('BitsPerComponent'), PDFNumber.of(8)); next.set(name('Filter'), name('DCTDecode')); next.delete(name('DecodeParms'));
      if (parts === 1) next.set(name('ColorSpace'), name('DeviceRGB'));
      doc.context.assign(ref, Raw.of(next, data));
    }
    free(c); await breathe();
  }
  return doc.save();
}

async function flatten(file: File, say: (t: string) => void) {
  const { PDFDocument } = await import('pdf-lib'), out = await PDFDocument.create(), doc = await show(file);
  for (let n = 1; n <= doc.numPages; n++) {
    say(`Page ${n} of ${doc.numPages}`);
    const { canvas: c, inches: [w, h] } = await paint(doc, n, { dpi: 110 }), image = await out.embedJpg(await (await toBlob(c, 'image/jpeg', 0.5)).arrayBuffer());
    out.addPage([w * 72, h * 72]).drawImage(image, { x: 0, y: 0, width: w * 72, height: h * 72 });
    free(c);
  }
  await doc.destroy();
  return out.save();
}

export default function CompressPdf() {
  const [level, setLevel] = useState<Level>('medium'), [files, setFiles] = useState<File[]>([]), [made, setMade] = useState<Made[]>([]), [flat, setFlat] = useState(false);
  const { busy, error, run } = useJob();
  const go = (list: File[], how: Level | 'flat') => run('Reading…', async (say) => {
    setFiles(list); setMade([]); setFlat(how === 'flat');
    const out: Made[] = [], stuck: string[] = [];
    for (const f of list) {
      const data = how === 'flat' ? await flatten(f, say) : await pictures(f, how, say);
      if (data.length < f.size * 0.97) out.push({ name: `${stem(f.name)}-small.pdf`, blob: new Blob([data], { type: 'application/pdf' }), was: f.size }); else stuck.push(f.name);
    }
    setMade(out);
    if (stuck.length) throw new Say(`${stuck.join(', ')} ${stuck.length > 1 ? 'are' : 'is'} already about as small as I can get ${stuck.length > 1 ? 'them' : 'it'}${how === 'flat' ? '' : ' without turning the pages into pictures'}.`);
  });
  return (
    <>
      <Pick label="How small?" of={[['light', 'A little, best quality'], ['medium', 'Good for email'], ['strong', 'As small as possible']] as const} value={level} set={(v) => { setLevel(v); if (files.length && !busy) go(files, v); }} />
      <Drop accept=".pdf,application/pdf" many onFiles={(f) => go(f, level)}>{files.length ? 'Choose other PDFs' : 'Choose PDFs'}</Drop>
      <Status busy={busy} error={error} />
      <Results of={made} zip="small-pdfs.zip" />
      {!!files.length && !busy && !flat && (
        <div className={styles.panel}>
          <p><strong>Still too big?</strong> I can turn every page into a picture. It’s often much smaller, but you can’t select the text any more.</p>
          <div className={styles.row}><button type="button" onClick={() => go(files, 'flat')}>Turn pages into pictures</button></div>
        </div>
      )}
    </>
  );
}
