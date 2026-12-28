'use client';
// Put a signature, words, a date or a tick on a PDF. What you see on the page is what is printed into the file.
import { useEffect, useRef, useState } from 'react';
import { save, stem } from '../lib/files';
import { canvas, toBlob } from '../lib/images';
import { edit, paint, show, write } from '../lib/pdf';
import { Drop, Field, follow, Pick, Status, useJob } from '../ui';
import styles from '../tools.module.css';

type Leaf = { url: string; ratio: number; points: number };
/** x, y, w are fractions of the page's width and height; ratio is width over height */
type Mark = { id: number; page: number; x: number; y: number; w: number; url: string; ratio: number; what: string };
const HAND = "'Snell Roundhand', 'Segoe Script', 'Brush Script MT', 'Dancing Script', 'Apple Chancery', cursive";
let ids = 0;

/** Words as a picture, tight around the ink, so any alphabet works in the file. */
function lettering(text: string, hand = false) {
  const font = hand ? `120px ${HAND}` : '500 96px Helvetica, Arial, sans-serif', [, m] = canvas(1, 1);
  m.font = font;
  const size = m.measureText(text), pad = 8, up = Math.ceil(size.actualBoundingBoxAscent) + pad, down = Math.ceil(size.actualBoundingBoxDescent) + pad;
  const left = Math.ceil(size.actualBoundingBoxLeft) + pad, [c, x] = canvas(left + size.actualBoundingBoxRight + pad, up + down);
  x.font = font; x.fillStyle = hand ? '#16255c' : '#111'; x.fillText(text, left, up);
  return c;
}
function tick() {
  const [c, x] = canvas(120, 110);
  x.strokeStyle = '#111'; x.lineWidth = 16; x.lineCap = x.lineJoin = 'round';
  x.beginPath(); x.moveTo(14, 60); x.lineTo(46, 94); x.lineTo(106, 16); x.stroke();
  return c;
}

function Pad({ use, close }: { use: (c: HTMLCanvasElement) => void; close: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), box = useRef<[number, number, number, number] | null>(null);
  const [how, setHow] = useState<'draw' | 'type'>('draw'), [name, setName] = useState(''), [inked, setInked] = useState(false);
  const wipe = () => { const c = ref.current; if (c) c.getContext('2d')!.clearRect(0, 0, c.width, c.height); box.current = null; setInked(false); };
  const down = (e: React.PointerEvent) => {
    const c = ref.current!, x = c.getContext('2d')!, r = c.getBoundingClientRect();
    let px = ((e.clientX - r.left) / r.width) * c.width, py = ((e.clientY - r.top) / r.height) * c.height, mx = px, my = py;
    x.strokeStyle = '#16255c'; x.lineWidth = 9; x.lineCap = x.lineJoin = 'round';
    const grow = (a: number, b: number) => { const o = box.current ?? [a, b, a, b]; box.current = [Math.min(o[0], a), Math.min(o[1], b), Math.max(o[2], a), Math.max(o[3], b)]; };
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + 0.1, py); x.stroke(); grow(px, py); setInked(true);
    follow(e, c, (fx, fy) => {
      const nx = fx * c.width, ny = fy * c.height, ax = (px + nx) / 2, ay = (py + ny) / 2;
      x.beginPath(); x.moveTo(mx, my); x.quadraticCurveTo(px, py, ax, ay); x.stroke();
      [px, py, mx, my] = [nx, ny, ax, ay]; grow(nx, ny);
    });
  };
  const done = () => {
    if (how === 'type') return use(lettering(name.trim(), true));
    const c = ref.current!, [a, b, d, e] = box.current!, x0 = Math.max(0, a - 12), y0 = Math.max(0, b - 12), w = Math.min(c.width, d + 12) - x0, h = Math.min(c.height, e + 12) - y0;
    const [out, x] = canvas(w, h);
    x.drawImage(c, x0, y0, w, h, 0, 0, w, h);
    use(out);
  };
  return (
    <div className={styles.panel}>
      <Pick label="Your signature" of={[['draw', 'Draw it'], ['type', 'Type it']] as const} value={how} set={(v) => { setHow(v); setInked(false); box.current = null; }} />
      {how === 'draw' ? <canvas ref={ref} width={1200} height={400} className={styles.pad} onPointerDown={down} aria-label="Draw your signature here" />
        : <Field label="Your name">{(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" style={{ fontFamily: HAND, fontSize: 30, height: 64 }} />}</Field>}
      <div className={styles.row}>
        <button type="button" className={styles.main} disabled={how === 'draw' ? !inked : !name.trim()} onClick={done}>Use this signature</button>
        {how === 'draw' && <button type="button" onClick={wipe}>Clear</button>}
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </div>
  );
}

export default function SignPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [leaves, setLeaves] = useState<Leaf[]>([]), [marks, setMarks] = useState<Mark[]>([]);
  const [open, setOpen] = useState<'' | 'sign' | 'text'>(''), [text, setText] = useState(''), [chosen, setChosen] = useState(0);
  const signature = useRef<HTMLCanvasElement | null>(null), pages = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), urls = useRef<string[]>([]);
  const { busy, error, run } = useJob();
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const load = ([f]: File[]) => run('Opening…', async (say) => {
    await edit(f);
    const doc = await show(f);
    setFile(f); setMarks([]); setLeaves([]);
    for (let n = 1; n <= doc.numPages; n++) {
      say(`Opening page ${n} of ${doc.numPages}`);
      const { canvas: c, inches } = await paint(doc, n, { wide: 1400 }), url = URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.85));
      urls.current.push(url);
      setLeaves((l) => [...l, { url, ratio: c.width / c.height, points: inches[0] * 72 }]);
    }
    await doc.destroy();
  });

  /** onto the middle of whichever page is most in view; `points` is how wide it should print */
  const put = (c: HTMLCanvasElement, what: string, points: number) => {
    const els = Array.from(pages.current!.children), ceiling = Math.max(0, bar.current!.getBoundingClientRect().bottom), seen = els.map((el) => { const r = el.getBoundingClientRect(); return Math.min(innerHeight, r.bottom) - Math.max(ceiling, r.top); });
    const page = seen.indexOf(Math.max(...seen)), r = els[page].getBoundingClientRect(), leaf = leaves[page], ratio = c.width / c.height, w = Math.min(0.9, points / leaf.points);
    const middle = (Math.max(ceiling, r.top) + Math.min(innerHeight, r.bottom)) / 2, h = (w / ratio) * leaf.ratio;
    const id = ++ids;
    setMarks((m) => [...m, { id, page, what, ratio, w, x: (1 - w) / 2, y: Math.min(1 - h, Math.max(0, (middle - r.top) / r.height - h / 2)), url: c.toDataURL('image/png') }]);
    setChosen(id); setOpen('');
  };
  const words = (t: string) => { const c = lettering(t); put(c, t, (c.width / 96) * 12); };
  const change = (id: number, by: Partial<Mark>) => setMarks((all) => all.map((m) => (m.id === id ? { ...m, ...by } : m)));
  const tall = (m: Mark, w = m.w) => (w / m.ratio) * leaves[m.page].ratio;
  const drag = (e: React.PointerEvent, m: Mark) => {
    const box = pages.current!.children[m.page], r = box.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width - m.x, dy = (e.clientY - r.top) / r.height - m.y;
    setChosen(m.id);
    follow(e, box, (x, y) => change(m.id, { x: Math.min(1 - m.w, Math.max(0, x - dx)), y: Math.min(1 - tall(m), Math.max(0, y - dy)) }));
  };
  const size = (e: React.PointerEvent, m: Mark) => {
    e.stopPropagation(); setChosen(m.id);
    follow(e, pages.current!.children[m.page], (x) => change(m.id, { w: Math.min(1 - m.x, ((1 - m.y) * m.ratio) / leaves[m.page].ratio, Math.max(0.015, x - m.x)) }));
  };
  const keys = (e: React.KeyboardEvent, m: Mark) => {
    const s = e.shiftKey ? 0.05 : 0.005, by = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
    if (e.key === 'Delete' || e.key === 'Backspace') setMarks(marks.filter((o) => o !== m));
    else if (by) change(m.id, { x: Math.min(1 - m.w, Math.max(0, m.x + by[0])), y: Math.min(1 - tall(m), Math.max(0, m.y + by[1])) });
    else return;
    e.preventDefault(); e.stopPropagation();
  };

  const finish = () => run('Saving…', async () => {
    const { degrees } = await import('pdf-lib'), doc = await edit(file!), look = await show(file!);
    for (const m of marks) {
      const image = await doc.embedPng(m.url), view = (await look.getPage(m.page + 1)).getViewport({ scale: 1 });
      const [x, y] = view.convertToPdfPoint(m.x * view.width, (m.y + tall(m)) * view.height), width = m.w * view.width;
      doc.getPage(m.page).drawImage(image, { x, y, width, height: width / m.ratio, rotate: degrees(view.rotation) });
    }
    await look.destroy();
    await save(await write(doc, `${stem(file!.name)}-signed.pdf`));
  });

  if (!file || !leaves.length) return <><Drop accept=".pdf,application/pdf" onFiles={load}>Choose a PDF</Drop><Status busy={busy} error={error} /></>;
  return (
    <>
      <div className={styles.bar} ref={bar}>
        <button type="button" onClick={() => (signature.current ? put(signature.current, 'Signature', 150) : setOpen('sign'))}>Signature</button>
        <button type="button" onClick={() => setOpen('text')}>Text</button>
        <button type="button" onClick={() => words(new Date().toLocaleDateString())}>Date</button>
        <button type="button" onClick={() => put(tick(), 'Tick', 13)}>Tick</button>
        <button type="button" className={styles.main} disabled={!!busy || !marks.length} onClick={finish}>Save PDF</button>
        {open === 'sign' && <Pad close={() => setOpen('')} use={(c) => { signature.current = c; put(c, 'Signature', 150); }} />}
        {open === 'text' && (
          <form className={styles.panel} onSubmit={(e) => { e.preventDefault(); if (text.trim()) { words(text.trim()); setText(''); } }}>
            <Field label="What should it say?">{(id) => <input id={id} autoFocus value={text} onChange={(e) => setText(e.target.value)} />}</Field>
            <div className={styles.row}><button className={styles.main} disabled={!text.trim()}>Add it</button><button type="button" onClick={() => setOpen('')}>Cancel</button></div>
          </form>
        )}
      </div>
      <Status busy={busy} error={error} />
      <p className={styles.fine}>Drag things where they belong. Pull the corner to resize.</p>
      <div className={styles.leaves} ref={pages}>
        {leaves.map((l, p) => (
          <div key={l.url} style={{ aspectRatio: String(l.ratio) }} onPointerDown={() => setChosen(0)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.url} alt={`Page ${p + 1}`} draggable={false} />
            {marks.filter((m) => m.page === p).map((m) => (
              <div key={m.id} role="group" tabIndex={0} aria-label={`${m.what}. Arrow keys move it, Delete removes it.`} className={styles.mark} data-on={m.id === chosen}
                style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, aspectRatio: String(m.ratio) }}
                onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.focus({ preventScroll: true }); drag(e, m); }} onKeyDown={(e) => { if (e.target === e.currentTarget) keys(e, m); }} onFocus={() => setChosen(m.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt="" draggable={false} />
                <button type="button" aria-label={`Remove ${m.what}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setMarks(marks.filter((o) => o !== m))}>×</button>
                <i onPointerDown={(e) => size(e, m)} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className={styles.row}>
        <button type="button" onClick={() => { signature.current = null; setOpen('sign'); }}>New signature</button>
        <Drop small accept=".pdf,application/pdf" onFiles={load}>Another PDF</Drop>
      </div>
    </>
  );
}
