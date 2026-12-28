'use client';
// Crop to an exact size: passport photos with a guide for the head and a sheet to print, and the shapes profiles want.
import { useEffect, useRef, useState } from 'react';
import { save, stem } from '../lib/files';
import { at300, canvas, IMAGES, readPic, toBlob, type Pic } from '../lib/images';
import { Drop, Field, follow, Status, useJob } from '../ui';
import styles from '../tools.module.css';

/** head: the least and most of the picture's height from chin to crown */
const SIZES = [
  { id: 'us', name: 'US passport or visa, 2 × 2 in', w: 600, h: 600, head: [0.5, 0.69] },
  { id: 'eu', name: 'UK, EU and most others, 35 × 45 mm', w: 413, h: 531, head: [0.64, 0.8] },
  { id: 'ca', name: 'Canada, 50 × 70 mm', w: 591, h: 827, head: [0.44, 0.51] },
  { id: 'square', name: 'Profile picture, square', w: 1200, h: 1200 },
  { id: 'portrait', name: 'Instagram post, 4:5', w: 1080, h: 1350 },
  { id: 'story', name: 'Story or reel, 9:16', w: 1080, h: 1920 },
  { id: 'wide', name: 'YouTube thumbnail, 16:9', w: 1280, h: 720 },
  { id: 'banner', name: 'LinkedIn banner, 4:1', w: 1584, h: 396 },
] as const;

export default function PassportPhoto() {
  const [file, setFile] = useState<File | null>(null), [pic, setPic] = useState<Pic | null>(null), [id, setId] = useState<string>('us');
  /** zoom 1 just covers the frame; x and y are where the picture's middle sits, as fractions of the frame */
  const [at, setAt] = useState({ zoom: 1, x: 0.5, y: 0.5, turn: 0 });
  const view = useRef<HTMLCanvasElement>(null), { busy, error, run } = useJob();
  const size = SIZES.find((s) => s.id === id)!, head = 'head' in size ? size.head : null;

  const place = (a: typeof at) => {
    if (!pic) return { k: 1, x: 0.5, y: 0.5 };
    const [w, h] = a.turn % 180 ? [pic.h, pic.w] : [pic.w, pic.h], k = Math.max(size.w / w, size.h / h) * a.zoom;
    // never let the edge of the picture into the frame
    const rx = (w * k) / size.w / 2, ry = (h * k) / size.h / 2;
    return { k, x: Math.min(rx, Math.max(1 - rx, a.x)), y: Math.min(ry, Math.max(1 - ry, a.y)) };
  };
  const cut = () => {
    const [c, x] = canvas(size.w, size.h), p = place(at);
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.translate(p.x * size.w, p.y * size.h); x.rotate((at.turn * Math.PI) / 180); x.scale(p.k, p.k);
    x.drawImage(pic!.source, -pic!.w / 2, -pic!.h / 2, pic!.w, pic!.h);
    return c;
  };
  useEffect(() => {
    const v = view.current;
    if (!v || !pic) return;
    const c = cut(); v.width = c.width; v.height = c.height; v.getContext('2d')!.drawImage(c, 0, 0);
  });
  useEffect(() => () => pic?.close(), [pic]);

  const load = ([f]: File[]) => run('Opening…', async () => { const p = await readPic(f); setPic(p); setFile(f); setAt({ zoom: 1, x: 0.5, y: 0.5, turn: 0 }); });
  const move = (by: Partial<typeof at>) => setAt((a) => { const n = { ...a, ...by }, p = place(n); return { ...n, x: p.x, y: p.y }; });
  const one = () => run('Saving…', async () => { await save({ name: `${stem(file!.name)}-${id}.jpg`, blob: await at300(await toBlob(cut(), 'image/jpeg', 0.95)) }); });
  /** as many as fit on a 6 by 4 inch print, with room to cut */
  const print = () => run('Saving…', async () => {
    const [c, x] = canvas(1800, 1200), p = cut(), gap = 24, cols = Math.floor((1740 + gap) / (p.width + gap)), rows = Math.floor((1140 + gap) / (p.height + gap));
    x.fillStyle = '#fff'; x.fillRect(0, 0, 1800, 1200); x.strokeStyle = '#bbb'; x.lineWidth = 2;
    const left = (1800 - cols * p.width - (cols - 1) * gap) / 2, top = (1200 - rows * p.height - (rows - 1) * gap) / 2;
    for (let i = 0; i < cols * rows; i++) { const a = Math.round(left + (i % cols) * (p.width + gap)), b = Math.round(top + Math.floor(i / cols) * (p.height + gap)); x.drawImage(p, a, b); x.strokeRect(a - 1, b - 1, p.width + 2, p.height + 2); }
    await save({ name: `${stem(file!.name)}-print-4x6.jpg`, blob: await at300(await toBlob(c, 'image/jpeg', 0.95)) });
  });

  if (!pic) return <><Drop accept={IMAGES} onFiles={load}>Choose a photo</Drop><Status busy={busy} error={error} /></>;
  return (
    <div className={styles.two}>
      <div className={styles.frame} style={{ aspectRatio: `${size.w} / ${size.h}`, maxWidth: `calc(62svh * ${size.w / size.h})` }}
        onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(), sx = (e.clientX - r.left) / r.width, sy = (e.clientY - r.top) / r.height, p = place(at); follow(e, e.currentTarget, (x, y) => move({ x: p.x + x - sx, y: p.y + y - sy })); }}>
        <canvas ref={view} aria-label="Your photo in its frame. Drag to move it." />
        {head && <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {head.map((h, i) => <ellipse key={i} cx="50" cy={12 + head[1] * 50} rx={h * 37 * (size.h / size.w)} ry={h * 50} />)}
        </svg>}
      </div>
      <div>
        <Field label="Size">{(f) => <select id={f} value={id} onChange={(e) => { setId(e.target.value); setAt((a) => ({ ...a, x: 0.5, y: 0.5 })); }}>{SIZES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}</Field>
        <Field label="Zoom">{(f) => <input id={f} type="range" min={1} max={5} step={0.01} value={at.zoom} onChange={(e) => move({ zoom: +e.target.value })} />}</Field>
        <div className={styles.row}>
          <button type="button" onClick={() => move({ turn: (at.turn + 90) % 360, x: 0.5, y: 0.5 })}>Turn</button>
          <Drop small accept={IMAGES} onFiles={load}>Another photo</Drop>
        </div>
        {head && <p className={styles.fine}>Drag the photo until the head, chin to crown, sits between the two ovals. Use a plain white or light wall, and check your country’s rules before you send it.</p>}
        <div className={styles.row}>
          <button type="button" className={styles.main} disabled={!!busy} onClick={one}>Save the photo</button>
          {head && <button type="button" disabled={!!busy} onClick={print}>Save a 4 × 6 in sheet to print</button>}
        </div>
        <Status busy={busy} error={error} />
      </div>
    </div>
  );
}
