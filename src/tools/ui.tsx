'use client';
// The pieces the tools are made of.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { bytes, save, saveAll, why, type Made } from './lib/files';
import styles from './tools.module.css';

/** Where files go in: click, drop, or paste. */
export function Drop({ accept, many, onFiles, children, small }: { accept: string; many?: boolean; onFiles: (files: File[]) => void; children: ReactNode; small?: boolean }) {
  const [over, setOver] = useState(false);
  const take = useRef(onFiles);
  take.current = onFiles;
  useEffect(() => {
    if (small) return;
    const paste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) { e.preventDefault(); take.current(many ? files : files.slice(0, 1)); }
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [small, many]);
  const give = (list: FileList | null) => { const files = Array.from(list ?? []); if (files.length) onFiles(many ? files : files.slice(0, 1)); };
  return (
    <label className={small ? styles.add : styles.drop} data-over={over}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); give(e.dataTransfer.files); }}>
      <input type="file" accept={accept} multiple={many} onChange={(e) => { give(e.target.files); e.target.value = ''; }} />
      <strong>{children}</strong>
      {!small && <span className={styles.fine}>Or drop {many ? 'them' : 'it'} here, or paste.</span>}
    </label>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className={styles.field}><label htmlFor={id}>{label}</label>{children(id)}{hint && <span className={styles.fine}>{hint}</span>}</div>;
}

/** One choice out of a few. */
export function Pick<T extends string | number>({ label, of, value, set }: { label: string; of: readonly (readonly [T, string])[]; value: T; set: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset className={styles.pick}>
      <legend>{label}</legend>
      <div>{of.map(([v, text]) => <label key={v}><input type="radio" name={name} checked={v === value} onChange={() => set(v)} /><span>{text}</span></label>)}</div>
    </fieldset>
  );
}

export function Check({ children, value, set }: { children: ReactNode; value: boolean; set: (v: boolean) => void }) {
  return <label className={styles.check}><input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} />{children}</label>;
}

/** A password box that can be read back. */
export function Secret({ label, value, set, fresh }: { label: string; value: string; set: (v: string) => void; fresh?: boolean }) {
  const [seen, setSeen] = useState(!!fresh);
  return (
    <Field label={label} hint={fresh && value && value.length < 12 ? 'Longer is safer. Aim for 12 or more.' : undefined}>{(id) => (
      <span className={styles.both}><input id={id} type={seen ? 'text' : 'password'} value={value} onChange={(e) => set(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} /><button type="button" aria-pressed={seen} onClick={() => setSeen(!seen)}>{seen ? 'Hide' : 'Show'}</button></span>
    )}</Field>
  );
}

/** Copies, and says so. */
export function Copy({ text, children = 'Copy', main }: { text: string; children?: ReactNode; main?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={main ? styles.main : undefined} disabled={!text} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* blocked: the text can still be selected */ }
    }}><span aria-live="polite">{done ? 'Copied' : children}</span></button>
  );
}

/** Runs something slow, with its progress and what went wrong. */
export function useJob() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const run = async (first: string, job: (say: (text: string) => void) => Promise<void>, otherwise = 'That didn’t work. Try again, or try another file.') => {
    setBusy(first); setError('');
    try { await job((t) => { if (live.current) setBusy(t); }); } catch (e) { console.error(e); if (live.current) setError(why(e, otherwise)); }
    if (live.current) setBusy('');
  };
  return { busy, error, setError, run };
}
export const Status = ({ busy, error }: { busy: string; error: string }) => (
  <p role="status" className={error ? styles.error : styles.busy}>{error || busy}</p>
);

const useUrl = (blob: Blob) => {
  const [url, setUrl] = useState('');
  useEffect(() => { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  return url;
};
function Row({ made }: { made: Made }) {
  const url = useUrl(made.blob), less = made.was ? Math.round((1 - made.blob.size / made.was) * 100) : 0;
  return (
    <li>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {made.blob.type.startsWith('image/') && url ? <img src={url} alt="" loading="lazy" /> : <span className={styles.leaf} aria-hidden="true">PDF</span>}
      <span><strong>{made.name}</strong><span className={styles.fine}>{made.was ? `${bytes(made.was)} to ${bytes(made.blob.size)}${less > 0 ? `, ${less}% smaller` : ''}` : bytes(made.blob.size)}</span></span>
      <button type="button" onClick={() => save(made)}>Save</button>
    </li>
  );
}
/** What came out, ready to save. */
export function Results({ of, zip }: { of: Made[]; zip: string }) {
  if (!of.length) return null;
  return (
    <section className={styles.results} aria-label="Finished files">
      <ul>{of.map((m, i) => <Row key={m.name + i} made={m} />)}</ul>
      {of.length > 1 && <button type="button" className={styles.main} onClick={() => saveAll(of, zip)}>Save all {of.length} as a zip</button>}
    </section>
  );
}

/** Follow the pointer from a press until it lets go; positions are fractions of the element. */
export function follow(e: React.PointerEvent, box: Element, move: (x: number, y: number) => void, end?: () => void) {
  e.preventDefault();
  const r = box.getBoundingClientRect(), id = e.pointerId;
  const at = (m: PointerEvent) => { if (m.pointerId === id) move((m.clientX - r.left) / r.width, (m.clientY - r.top) / r.height); };
  const stop = (m: PointerEvent) => {
    if (m.pointerId !== id) return;
    removeEventListener('pointermove', at); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop);
    end?.();
  };
  addEventListener('pointermove', at); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
}
