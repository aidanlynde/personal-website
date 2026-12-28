'use client';
import { useState } from 'react';
import { Say, stem, why, type Made } from '../lib/files';
import { IMAGES } from '../lib/images';
import { addPhoto, PAPER, write } from '../lib/pdf';
import { Check, Drop, Pick, Results, Status, useJob } from '../ui';
import styles from '../tools.module.css';

export default function ImagesToPdf() {
  const [files, setFiles] = useState<File[]>([]), [paper, setPaper] = useState<keyof typeof PAPER>('letter'), [edge, setEdge] = useState(true), [made, setMade] = useState<Made[]>([]);
  const { busy, error, run } = useJob();
  const list = (next: File[]) => { setFiles(next); setMade([]); };
  const move = (i: number, by: number) => { const n = [...files]; n.splice(i + by, 0, ...n.splice(i, 1)); list(n); };
  const go = () => run('Making your PDF…', async (say) => {
    const { PDFDocument } = await import('pdf-lib'), doc = await PDFDocument.create(), wrong: string[] = [];
    for (let i = 0; i < files.length; i++) {
      say(`Adding picture ${i + 1} of ${files.length}`);
      try { await addPhoto(doc, files[i], paper, edge ? 36 : 0); } catch (e) { wrong.push(why(e, `I couldn’t add ${files[i].name}.`)); }
    }
    if (doc.getPageCount()) setMade([await write(doc, files.length > 1 ? 'photos.pdf' : `${stem(files[0].name)}.pdf`)]);
    if (wrong.length) throw new Say(wrong.join(' '));
  });
  return (
    <>
      <Drop accept={IMAGES} many onFiles={(f) => list([...files, ...f])}>{files.length ? 'Add more pictures' : 'Choose pictures'}</Drop>
      {!!files.length && <>
        <ol className={styles.list}>
          {files.map((f, i) => (
            <li key={f.name + f.lastModified + i}><span>{f.name}</span>
              <button type="button" aria-label={`Move ${f.name} up`} disabled={!i} onClick={() => move(i, -1)}>↑</button>
              <button type="button" aria-label={`Move ${f.name} down`} disabled={i === files.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => list(files.filter((_, k) => k !== i))}>×</button></li>
          ))}
        </ol>
        <Pick label="Page size" of={[['letter', 'Letter'], ['a4', 'A4'], ['photo', 'Same shape as each picture']] as const} value={paper} set={(v) => { setPaper(v); setMade([]); }} />
        <Check value={edge} set={(v) => { setEdge(v); setMade([]); }}>Leave a margin</Check>
        <div className={styles.row}><button type="button" className={styles.main} disabled={!!busy} onClick={go}>Make the PDF</button></div>
      </>}
      <Status busy={busy} error={error} />
      <Results of={made} zip="photos.zip" />
    </>
  );
}
