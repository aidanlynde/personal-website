'use client';
// Solid boxes over what others shouldn't see. The saved picture is new pixels, so nothing is left underneath.
import { useEffect, useRef, useState } from 'react';
import { save, stem } from '../lib/files';
import { draw, IMAGES, readPic, toBlob } from '../lib/images';
import { Drop, follow, Status, useJob } from '../ui';
import styles from '../tools.module.css';

type Box = [x: number, y: number, w: number, h: number];
export default function RedactImage() {
  const [file, setFile] = useState<File | null>(null), [boxes, setBoxes] = useState<Box[]>([]), [now, setNow] = useState<Box | null>(null);
  const base = useRef<HTMLCanvasElement | null>(null), view = useRef<HTMLCanvasElement>(null), { busy, error, run } = useJob();
  const load = ([f]: File[]) => run('Opening…', async () => { const p = await readPic(f); base.current = draw(p, 6000, true); p.close(); setBoxes([]); setFile(f); });
  useEffect(() => {
    const v = view.current, b = base.current;
    if (!v || !b) return;
    if (v.width !== b.width || v.height !== b.height) { v.width = b.width; v.height = b.height; }
    const x = v.getContext('2d')!;
    x.drawImage(b, 0, 0); x.fillStyle = '#000';
    for (const [l, t, w, h] of now ? [...boxes, now] : boxes) x.fillRect(Math.floor(l * v.width), Math.floor(t * v.height), Math.ceil(w * v.width), Math.ceil(h * v.height));
  }, [file, boxes, now]);
  const down = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), sx = (e.clientX - r.left) / r.width, sy = (e.clientY - r.top) / r.height, in01 = (n: number) => Math.min(1, Math.max(0, n));
    let box: Box | null = null;
    follow(e, e.currentTarget, (px, py) => { const x = in01(px), y = in01(py); box = [Math.min(sx, x), Math.min(sy, y), Math.abs(x - sx), Math.abs(y - sy)]; setNow(box); },
      () => { const b = box; setNow(null); if (b && b[2] * r.width > 3 && b[3] * r.height > 3) setBoxes((all) => [...all, b]); });
  };
  if (!file) return <><Drop accept={IMAGES} onFiles={load}>Choose a picture</Drop><Status busy={busy} error={error} /></>;
  return (
    <>
      <div className={styles.bar}>
        <button type="button" disabled={!boxes.length} onClick={() => setBoxes(boxes.slice(0, -1))}>Undo</button>
        <Drop small accept={IMAGES} onFiles={load}>Another picture</Drop>
        <button type="button" className={styles.main} disabled={!boxes.length || !!busy} onClick={() => run('Saving…', async () => { await save({ name: `${stem(file.name)}-hidden.png`, blob: await toBlob(view.current!, 'image/png') }); })}>Save picture</button>
      </div>
      <Status busy={busy} error={error} />
      <p className={styles.fine}>Drag across anything private. The boxes are solid because blurred text can often be read again.</p>
      <canvas ref={view} className={styles.canvas} onPointerDown={down} aria-label="Your picture. Drag to draw a black box." />
    </>
  );
}
