'use client';
// An invoice as a clean one-page (or longer) PDF. The last one is remembered on this device only.
import { useEffect, useState } from 'react';
import { save, Say } from '../lib/files';
import { draw, readPic } from '../lib/images';
import { Drop, Field, Status, useJob } from '../ui';
import styles from '../tools.module.css';

type Item = { what: string; many: string; each: string };
type Bill = { from: string; to: string; no: string; date: string; due: string; money: string; items: Item[]; tax: string; off: string; notes: string; logo: string };
const KEY = 'tools-invoice', MONEY = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'JPY', 'INR', 'MXN', 'BRL', 'SEK', 'NOK', 'DKK', 'PLN', 'SGD', 'HKD', 'ZAR'];
const day = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const fresh = (): Bill => ({ from: '', to: '', no: '1', date: '', due: '', money: 'USD', items: [{ what: '', many: '1', each: '' }], tax: '', off: '', notes: '', logo: '' });
const num = (s: string) => { const n = parseFloat(s.replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const read = (d: string) => (d ? new Date(`${d}T12:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '');

export function totals(b: Pick<Bill, 'items' | 'tax' | 'off' | 'money'>) {
  const unit = 10 ** (new Intl.NumberFormat('en', { style: 'currency', currency: b.money }).resolvedOptions().maximumFractionDigits ?? 2), round = (n: number) => Math.round((n + Number.EPSILON) * unit) / unit;
  const lines = b.items.map((i) => round(num(i.many) * num(i.each))), sub = round(lines.reduce((a, n) => a + n, 0)), off = round(Math.min(sub, num(b.off))), tax = round((sub - off) * num(b.tax) / 100);
  return { lines, sub, off, tax, total: round(sub - off + tax) };
}

async function make(b: Bill) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib'), doc = await PDFDocument.create();
  const plain = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), known = new Set(plain.getCharacterSet());
  // the built-in font has the western European letters; anything else has to be said, not silently dropped
  const clean = (s: string) => Array.from(s.replace(/[\u202f\u00a0\u2009]/g, ' ').replace(/\t/g, '  ').normalize('NFC')).map((ch) => {
    if (ch === '\n' || known.has(ch.codePointAt(0)!)) return ch;
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (base && Array.from(base).every((c) => known.has(c.codePointAt(0)!))) return base;
    throw new Say(`The PDF’s font doesn’t have “${ch}”. Take it out and try again.`);
  }).join('');
  const cash = (n: number) => { const f = (currencyDisplay: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency: b.money, currencyDisplay }).format(n); try { return clean(f('narrowSymbol')); } catch { return clean(f('code')); } };
  const ink = rgb(0.08, 0.09, 0.11), soft = rgb(0.38, 0.41, 0.45), W = 612, H = 792, L = 54, R = W - 54;
  let page = doc.addPage([W, H]), y = H - 60;
  const text = (s: string, x: number, at: number, size = 10.5, font = plain, color = ink, right = false) => { const t = clean(s); page.drawText(t, { x: right ? x - font.widthOfTextAtSize(t, size) : x, y: at, size, font, color }); };
  const wrap = (s: string, wide: number, size = 10.5) => clean(s).split('\n').flatMap((line) => {
    const out: string[] = []; let now = '';
    for (let word of line.split(' ')) {
      while (plain.widthOfTextAtSize(word, size) > wide) { let n = word.length - 1; while (n > 1 && plain.widthOfTextAtSize(word.slice(0, n), size) > wide) n--; if (now) out.push(now); out.push(word.slice(0, n)); word = word.slice(n); now = ''; }
      const next = now ? `${now} ${word}` : word;
      if (plain.widthOfTextAtSize(next, size) > wide) { out.push(now); now = word; } else now = next;
    }
    return [...out, now];
  });
  const need = (h: number) => { if (y - h < 54) { page = doc.addPage([W, H]); y = H - 60; return true; } return false; };
  const rule = (at: number) => page.drawLine({ start: { x: L, y: at }, end: { x: R, y: at }, thickness: 0.6, color: rgb(0.8, 0.8, 0.8) });

  text('Invoice', L, y - 14, 30, bold);
  if (b.logo) { const im = await doc.embedPng(b.logo), k = Math.min(150 / im.width, 54 / im.height); page.drawImage(im, { x: R - im.width * k, y: y + 12 - im.height * k, width: im.width * k, height: im.height * k }); }
  y -= 62;
  const top = y, block = (title: string, s: string, x: number, wide: number) => { let at = top; text(title, x, at, 9.5, plain, soft); wrap(s, wide).forEach((l, i) => text(l, x, (at -= i ? 14 : 16), 10.5, i ? plain : bold)); return at; };
  let low = Math.min(block('From', b.from, L, 170), block('Bill to', b.to, L + 185, 170)), at = top;
  for (const [k, v] of [['Number', b.no], ['Date', read(b.date)], ['Due', read(b.due)]]) if (v) { text(k, R - 130, at, 9.5, plain, soft); text(v, R, at, 10.5, plain, ink, true); at -= 16; }
  low = Math.min(low, at);
  y = low - 34;
  const head = () => { text('Description', L, y, 9.5, plain, soft); text('Qty', 380, y, 9.5, plain, soft, true); text('Price', 465, y, 9.5, plain, soft, true); text('Amount', R, y, 9.5, plain, soft, true); y -= 8; rule(y); y -= 17; };
  head();
  const t = totals(b);
  b.items.forEach((item, i) => {
    if (!item.what && !t.lines[i]) return;
    const lines = wrap(item.what || 'Item', 280);
    if (need(lines.length * 14 + 10)) head();
    lines.forEach((l, k) => text(l, L, y - k * 14)); text(item.many || '0', 380, y, 10.5, plain, ink, true); text(cash(num(item.each)), 465, y, 10.5, plain, ink, true); text(cash(t.lines[i]), R, y, 10.5, plain, ink, true);
    y -= lines.length * 14 + 5; rule(y + 3); y -= 12;
  });
  need(110); y -= 6;
  const sums: [string, string][] = t.off || t.tax ? [['Subtotal', cash(t.sub)], ...(t.off ? [['Discount', `-${cash(t.off)}`] as [string, string]] : []), ...(t.tax ? [[`Tax (${num(b.tax)}%)`, cash(t.tax)] as [string, string]] : [])] : [];
  for (const [k, v] of sums) { text(k, 400, y, 10.5, plain, soft); text(v, R, y, 10.5, plain, ink, true); y -= 17; }
  y -= 6; text('Total', 400, y, 14, bold); text(cash(t.total), R, y, 14, bold, ink, true); y -= 40;
  if (b.notes.trim()) { need(32); text('Notes', L, y, 9.5, plain, soft); y -= 16; for (const l of wrap(b.notes, 340)) { need(14); text(l, L, y); y -= 14; } }
  doc.setTitle(`Invoice ${b.no}`);
  return new Blob([await doc.save()], { type: 'application/pdf' });
}

export default function Invoice() {
  const [b, setB] = useState<Bill>(fresh), [ready, setReady] = useState(false), { busy, error, run } = useJob();
  useEffect(() => {
    let old: Partial<Bill> = {};
    try { old = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* start fresh */ }
    setB({ ...fresh(), date: day(), due: day(30), ...old }); setReady(true);
  }, []);
  useEffect(() => { if (ready) try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* private mode, or a full disk */ } }, [b, ready]);
  const set = (by: Partial<Bill>) => setB((o) => ({ ...o, ...by })), item = (i: number, by: Partial<Item>) => set({ items: b.items.map((o, k) => (k === i ? { ...o, ...by } : o)) });
  const t = totals(b), cash = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: b.money }).format(n);
  const logo = ([f]: File[]) => run('Reading your logo…', async () => { const p = await readPic(f), c = draw(p, 600); p.close(); set({ logo: c.toDataURL('image/png') }); });
  /** the next number and new dates, with everyone's details kept */
  const next = () => set({ no: b.no.replace(/\d+(?=\D*$)/, (n) => String(+n + 1).padStart(n.length, '0')), date: day(), due: day(30), items: fresh().items, off: '' });
  return (
    <>
      <div className={styles.cols}>
        <Field label="From">{(id) => <textarea id={id} rows={4} value={b.from} placeholder={'Your name\nAddress\nEmail'} onChange={(e) => set({ from: e.target.value })} />}</Field>
        <Field label="Bill to">{(id) => <textarea id={id} rows={4} value={b.to} placeholder={'Client\nAddress'} onChange={(e) => set({ to: e.target.value })} />}</Field>
      </div>
      <div className={styles.cols}>
        <Field label="Invoice number">{(id) => <input id={id} value={b.no} onChange={(e) => set({ no: e.target.value })} />}</Field>
        <Field label="Date">{(id) => <input id={id} type="date" value={b.date} onChange={(e) => set({ date: e.target.value })} />}</Field>
        <Field label="Due">{(id) => <input id={id} type="date" value={b.due} onChange={(e) => set({ due: e.target.value })} />}</Field>
        <Field label="Currency">{(id) => <select id={id} value={b.money} onChange={(e) => set({ money: e.target.value })}>{MONEY.map((m) => <option key={m}>{m}</option>)}</select>}</Field>
      </div>
      <ul className={styles.items}>
        {b.items.map((it, i) => (
          <li key={i}>
            <input aria-label={`Item ${i + 1}`} placeholder="What it’s for" value={it.what} onChange={(e) => item(i, { what: e.target.value })} />
            <input aria-label={`Quantity of item ${i + 1}`} placeholder="Qty" inputMode="decimal" value={it.many} onChange={(e) => item(i, { many: e.target.value })} />
            <input aria-label={`Price of item ${i + 1}`} placeholder="Price" inputMode="decimal" value={it.each} onChange={(e) => item(i, { each: e.target.value })} />
            <output>{cash(t.lines[i])}</output>
            <button type="button" aria-label={`Remove item ${i + 1}`} disabled={b.items.length === 1} onClick={() => set({ items: b.items.filter((_, k) => k !== i) })}>×</button>
          </li>
        ))}
      </ul>
      <div className={styles.row}><button type="button" onClick={() => set({ items: [...b.items, { what: '', many: '1', each: '' }] })}>Add a line</button></div>
      <div className={styles.cols}>
        <Field label="Discount">{(id) => <input id={id} inputMode="decimal" placeholder="0" value={b.off} onChange={(e) => set({ off: e.target.value })} />}</Field>
        <Field label="Tax %">{(id) => <input id={id} inputMode="decimal" placeholder="0" value={b.tax} onChange={(e) => set({ tax: e.target.value })} />}</Field>
        <div className={styles.field}><span>Total</span><output className={styles.big}>{cash(t.total)}</output></div>
      </div>
      <Field label="Notes">{(id) => <textarea id={id} rows={3} value={b.notes} placeholder="How to pay you" onChange={(e) => set({ notes: e.target.value })} />}</Field>
      <div className={styles.row}>
        <button type="button" className={styles.main} disabled={!!busy} onClick={() => run('Making your invoice…', async () => { await save({ name: `invoice-${b.no.replace(/[^\w-]+/g, '-') || '1'}.pdf`, blob: await make(b) }); })}>Save PDF</button>
        <button type="button" onClick={next}>Start the next one</button>
        {b.logo ? <button type="button" onClick={() => set({ logo: '' })}>Remove logo</button> : <Drop small accept="image/*" onFiles={logo}>Add a logo</Drop>}
      </div>
      <Status busy={busy} error={error} />
      <p className={styles.fine}>Your details are remembered on this device only. <button type="button" className={styles.text} onClick={() => setB({ ...fresh(), date: day(), due: day(30) })}>Clear them</button></p>
    </>
  );
}
