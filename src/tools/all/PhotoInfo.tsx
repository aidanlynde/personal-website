'use client';
import { useState } from 'react';
import { breathe, Say, stem, why, type Made } from '../lib/files';
import { draw, free, IMAGES, readPic, toBlob } from '../lib/images';
import { notes, record, strip } from '../lib/strip';
import { Drop, Results, Status, useJob } from '../ui';
import styles from '../tools.module.css';

type Found = { name: string; rows: [string, string][]; place: [number, number] | null; more: number };
const SAID = ['latitude', 'longitude', 'Make', 'Model', 'LensModel', 'DateTimeOriginal', 'CreateDate', 'Software', 'Artist', 'Copyright', 'OwnerName', 'CameraOwnerName', 'BodySerialNumber', 'SerialNumber', 'LensSerialNumber', 'ImageDescription', 'UserComment', 'Orientation'];

async function inspect(f: File, bytes: Uint8Array): Promise<Found & { turn: number }> {
  const { default: exifr } = await import('exifr/dist/full.esm.mjs');
  const ask = async (b: Blob) => { try { return (await exifr.parse(b, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, icc: false, jfif: false, ihdr: false, translateValues: false })) ?? {}; } catch { return {}; /* nothing it can read */ } };
  let d: Record<string, unknown> = await ask(f);
  const raw = d.latitude === undefined && !d.Make && !d.Model ? record(bytes) : null;
  if (raw) d = { ...d, ...(await ask(new Blob([raw]))) };
  delete d.errors;
  const s = (k: string) => { const v = d[k]; return typeof v === 'string' ? v.replace(/\0/g, '').trim() : typeof v === 'number' ? String(v) : ''; }, taken = d.DateTimeOriginal ?? d.CreateDate;
  const make = s('Make'), model = s('Model'), rows: [string, string][] = ([
    ['Taken', taken instanceof Date && !Number.isNaN(+taken) ? taken.toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' }) : ''],
    ['Camera', model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`.trim()], ['Lens', s('LensModel')], ['Serial number', s('BodySerialNumber') || s('SerialNumber')],
    ['Owner', s('CameraOwnerName') || s('OwnerName') || s('Artist')], ['Copyright', s('Copyright')], ['Description', s('ImageDescription')], ['Software', s('Software')],
    ...notes(bytes),
  ] as [string, string][]).filter(([, v]) => v);
  const place = typeof d.latitude === 'number' && typeof d.longitude === 'number' && Number.isFinite(d.latitude) && Number.isFinite(d.longitude) ? [d.latitude, d.longitude] as [number, number] : null;
  return { name: f.name, rows, place, more: Object.keys(d).filter((k) => !SAID.includes(k)).length, turn: Number(d.Orientation) || 1 };
}

export default function PhotoInfo() {
  const [found, setFound] = useState<Found[]>([]), [made, setMade] = useState<Made[]>([]), { busy, error, run } = useJob();
  const go = (files: File[]) => run('Looking…', async (say) => {
    setFound([]); setMade([]);
    const wrong: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i]; say(`Looking at ${i + 1} of ${files.length}`); await breathe();
      try {
        const bytes = new Uint8Array(await f.arrayBuffer()), { turn, ...info } = await inspect(f, bytes);
        let blob = strip(bytes, turn), ext = f.name.includes('.') ? f.name.split('.').pop()! : 'jpg';
        const p = await readPic(f); // also makes sure that it is a picture
        if (!blob) { const c = draw(p, Infinity, true); blob = await toBlob(c, 'image/jpeg', 0.95); free(c); ext = 'jpg'; }
        p.close();
        if (!info.place && !info.rows.length && !info.more && blob.size !== f.size) info.more = -1;
        const out = { name: `${stem(f.name)}-clean.${ext}`, blob };
        setFound((a) => [...a, info]); setMade((a) => [...a, out]);
      } catch (e) { wrong.push(why(e, `I couldn’t open ${f.name}.`)); }
    }
    if (wrong.length) throw new Say(wrong.join(' '));
  });
  return (
    <>
      <Drop accept={IMAGES} many onFiles={go}>{found.length ? 'Choose other photos' : 'Choose photos'}</Drop>
      <Status busy={busy} error={error} />
      {found.map((f, i) => (
        <section key={f.name + i} className={styles.panel}>
          <p><strong>{f.name}</strong></p>
          {f.place && <p>It says where it was taken: {f.place.map((n) => n.toFixed(5)).join(', ')}. <a href={`https://www.openstreetmap.org/?mlat=${f.place[0]}&mlon=${f.place[1]}#map=16/${f.place[0]}/${f.place[1]}`} target="_blank" rel="noreferrer">See it on OpenStreetMap</a></p>}
          {f.rows.length > 0 && <dl className={styles.facts}>{f.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
          {f.more < 0 ? <p>There’s something extra in this file that I can’t read. The copy leaves it out.</p> : !f.place && !f.rows.length && !f.more ? <p>I found nothing hidden in this one.</p> : f.more > 0 && <p className={styles.fine}>And {f.more} other detail{f.more > 1 ? 's' : ''}.</p>}
        </section>
      ))}
      {made.length > 0 && !busy && <p>{made.length > 1 ? 'Here are copies' : 'Here’s a copy'} with all of that taken out.</p>}
      <Results of={made} zip="clean-photos.zip" />
    </>
  );
}
