'use client';
// Pages from any number of PDFs and photos on one table: move, turn, drop, then save together or apart.
import { useEffect, useRef, useState } from 'react';
import { breathe, isPdf, pagesIn, saveAll, save, Say, why, type Made } from '../lib/files';
import { IMAGES } from '../lib/images';
import { addPhoto, edit, show, thumb, write } from '../lib/pdf';
import { Drop, Field, Status, useJob } from '../ui';
import styles from '../tools.module.css';

type Sheet = { id: number; file: File; page: number; turn: number; url: string; ratio: number };
let ids = 0;

export default function MergeSplit() {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [undo, setUndo] = useState<Sheet[][]>([]);
  const [only, setOnly] = useState('');
  const held = useRef(-1), urls = useRef<string[]>([]);
  const { busy, error, setError, run } = useJob();
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const change = (next: Sheet[]) => { setUndo((u) => [...u.slice(-30), sheets]); setSheets(next); };

  const add = (files: File[]) => run('Reading…', async (say) => {
    const wrong: string[] = [];
    for (let file of files) {
      try {
        if (!isPdf(file)) {
          const { PDFDocument } = await import('pdf-lib'), doc = await PDFDocument.create();
          await addPhoto(doc, file);
          const made = await write(doc, file.name);
          file = new File([made.blob], made.name, { type: 'application/pdf' });
        }
        await edit(file); // find out now if it can't be changed
        const doc = await show(file);
        for (let n = 1; n <= doc.numPages; n++) {
          say(`Reading ${file.name}, page ${n} of ${doc.numPages}`);
          const t = await thumb(doc, n, 260);
          urls.current.push(t.url);
          setSheets((s) => [...s, { id: ++ids, file, page: n - 1, turn: 0, ...t }]);
        }
        await doc.destroy();
      } catch (e) { wrong.push(why(e, `I couldn’t open ${file.name}.`)); }
    }
    if (wrong.length) throw new Say(wrong.join(' '));
  });

  const build = async (list: Sheet[]) => {
    const { PDFDocument, degrees } = await import('pdf-lib');
    const out = await PDFDocument.create(), files = Array.from(new Set(list.map((s) => s.file))), pages = new Map<Sheet, Awaited<ReturnType<typeof out.copyPages>>[number]>();
    for (const file of files) {
      const mine = list.filter((s) => s.file === file);
      (await out.copyPages(await edit(file), mine.map((s) => s.page))).forEach((p, i) => pages.set(mine[i], p));
    }
    for (const s of list) { const p = pages.get(s)!; p.setRotation(degrees((p.getRotation().angle + s.turn) % 360)); out.addPage(p); }
    return out;
  };
  const together = () => run('Putting it together…', async () => {
    const list = only.trim() ? pagesIn(only, sheets.length).map((i) => sheets[i]) : sheets;
    await save(await write(await build(list), new Set(list.map((s) => s.file)).size > 1 ? 'combined.pdf' : sheets[0].file.name.replace(/\.pdf$/i, '-new.pdf')));
  });
  const apart = () => run('Splitting…', async (say) => {
    const made: Made[] = [], list = only.trim() ? pagesIn(only, sheets.length) : sheets.map((_, i) => i);
    for (const i of list) { say(`Splitting page ${i + 1}`); made.push(await write(await build([sheets[i]]), `page-${String(i + 1).padStart(String(sheets.length).length, '0')}.pdf`)); await breathe(); }
    await saveAll(made, 'pages.zip');
  });
  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || to >= sheets.length || from === to) return;
    const next = [...sheets]; next.splice(to, 0, ...next.splice(from, 1)); change(next);
  };

  if (!sheets.length) return <><Drop accept={`.pdf,application/pdf,${IMAGES}`} many onFiles={add}>Choose PDFs or photos</Drop><Status busy={busy} error={error} /></>;
  return (
    <>
      <ol className={styles.sheets}>
        {sheets.map((s, i) => (
          <li key={s.id} draggable onDragStart={(e) => { held.current = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
            onDragOver={(e) => { if (held.current >= 0) e.preventDefault(); }} onDrop={(e) => { if (held.current < 0) return; e.preventDefault(); move(held.current, i); held.current = -1; }} onDragEnd={() => { held.current = -1; }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span className={styles.sheet}><img src={s.url} alt={`Page ${s.page + 1} of ${s.file.name}`} draggable={false} style={{ rotate: `${s.turn}deg`, scale: s.turn % 180 ? String(Math.min(s.ratio, 1 / s.ratio)) : undefined }} /></span>
            <span className={styles.no}>{i + 1}</span>
            <span className={styles.moves}>
              <button type="button" aria-label={`Move page ${i + 1} earlier`} disabled={!i} onClick={() => move(i, i - 1)}>←</button>
              <button type="button" aria-label={`Turn page ${i + 1}`} onClick={() => change(sheets.map((o) => (o === s ? { ...o, turn: (o.turn + 90) % 360 } : o)))}>↻</button>
              <button type="button" aria-label={`Remove page ${i + 1}`} onClick={() => { setError(''); change(sheets.filter((o) => o !== s)); }}>×</button>
              <button type="button" aria-label={`Move page ${i + 1} later`} disabled={i === sheets.length - 1} onClick={() => move(i, i + 1)}>→</button>
            </span>
          </li>
        ))}
      </ol>
      <div className={styles.row}>
        <Drop small accept={`.pdf,application/pdf,${IMAGES}`} many onFiles={add}>Add more</Drop>
        <button type="button" disabled={!undo.length || !!busy} onClick={() => { setSheets(undo[undo.length - 1]); setUndo(undo.slice(0, -1)); }}>Undo</button>
        <button type="button" disabled={!!busy} onClick={() => { setUndo([]); setSheets([]); setOnly(''); setError(''); }}>Start over</button>
      </div>
      <Field label="Only some pages (optional)" hint="Like 1-3, 7. Leave it empty for all of them.">{(id) => <input id={id} value={only} onChange={(e) => setOnly(e.target.value)} inputMode="text" autoComplete="off" />}</Field>
      <div className={styles.row}>
        <button type="button" className={styles.main} disabled={!!busy} onClick={together}>Save as one PDF</button>
        <button type="button" disabled={!!busy} onClick={apart}>Save each page on its own</button>
      </div>
      <Status busy={busy} error={error} />
    </>
  );
}
