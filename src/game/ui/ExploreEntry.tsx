'use client';
// The way into Explore mode from the tour: a control in the tour's HUD row beside the season toggle (rendered by
// Overlay.tsx), and the E key. On a computer it drops you into the game where the tour is; on phones and touch
// screens the game can't be played, so it opens a small sheet that says so and offers the checkpoints as quick
// links into the tour's chapters instead.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CHAPTERS } from '@/journey/chapters';
import { layout } from '@/journey/progress';
import { CHECKPOINTS } from '../checkpoints';
import { commands, useGame } from '../store';
import styles from './entry.module.css';

// a computer: a mouse or trackpad (phones and tablets without one report a coarse pointer and no hover). Any window
// from 520 px wide plays: the browser panes and half-screen windows people actually use are often under 900
const DESKTOP = '(hover: hover) and (pointer: fine) and (min-width: 520px)';
const TEASED = 'journey-explore-teased';

/** true on a computer with a keyboard and room for the HUD; null until known (server render, first paint) */
export function useDesktop() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const q = matchMedia(DESKTOP);
    const f = () => setOk(q.matches);
    f(); q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, []);
  return ok;
}

const { starts } = layout(CHAPTERS);

/** Move the camera with the reader, falling back to scroll during initial load. */
export function scrollToChapter(id: string) {
  const i = CHAPTERS.findIndex((c) => c.id === id);
  if (i < 0) return;
  // one scroll unit is the overlay's stable viewport height (--jvh is a hundredth of it)
  const unit = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--jvh')) * 100 || innerHeight;
  if (dispatchEvent(new CustomEvent('journey:chapter', { detail: id, cancelable: true }))) {
    dispatchEvent(new CustomEvent('journey:scrollTo', { detail: ((starts[i] + 4) / 100) * unit }));
  }
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-chapter="${id}"]`)?.focus({ preventScroll: true }));
}

/** start drawing the game's map before it is needed (a hover over Explore is a good hint) */
const warmMap = () => {
  commands.send({ type: 'prefetch' });
  import('./mapArt').then((m) => m.ensureMapArt()).catch(() => {});
};

const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable]');

export default function ExploreEntry() {
  const mode = useGame((s) => s.mode);
  const desktop = useDesktop();
  const [sheet, setSheet] = useState(false);
  const [teaser, setTeaser] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const touring = mode === 'tour';

  const enter = useCallback(() => {
    setTeaser(false);
    btn.current?.blur();
    commands.send({ type: 'enter' });
  }, []);

  // E enters from the tour (inside the game the input layer owns the keys)
  useEffect(() => {
    if (!desktop || !touring || sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyE' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      enter();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [desktop, touring, enter, sheet]);

  // a one-line teaser the first time (computers only), once the print has come in
  useEffect(() => {
    if (!desktop) return;
    let seen = false;
    try { seen = localStorage.getItem(TEASED) === '1'; } catch { /* private mode */ }
    if (seen) return;
    const show = setTimeout(() => {
      setTeaser(true);
      try { localStorage.setItem(TEASED, '1'); } catch { /* private mode */ }
    }, 3200);
    const hide = setTimeout(() => setTeaser(false), 3200 + 9000);
    return () => { clearTimeout(show); clearTimeout(hide); };
  }, [desktop]);

  useEffect(() => { if (!touring) setTeaser(false); }, [touring]);

  return (
    <span className={styles.entry} data-tour-only="collapse" data-nodrag>
      {desktop && <button type="button" className={styles.explore} aria-haspopup="dialog"
        onClick={() => { setTeaser(false); setSheet(true); }}>Sections</button>}
      <button
        ref={btn}
        data-explore
        type="button"
        className={styles.explore}
        tabIndex={touring ? 0 : -1}
        aria-haspopup={desktop === false ? 'dialog' : undefined}
        title={desktop ? 'Explore the map as a game (E)' : 'Explore'}
        onClick={() => (desktop ? enter() : setSheet(true))}
        onPointerEnter={() => { if (desktop) warmMap(); }}
        onFocus={() => { if (desktop) warmMap(); }}
      >
        <span className={styles.glyph} aria-hidden />
        {desktop === false ? 'Sections' : 'Explore'}
        {desktop && <kbd className={styles.kbd}>E</kbd>}
      </button>
      {teaser && desktop && !sheet && (
        <button type="button" className={styles.teaser} onClick={enter}>
          New · walk, ride and ski the map yourself
        </button>
      )}
      {sheet && <SectionSheet desktop={!!desktop} onClose={() => setSheet(false)} />}
    </span>
  );
}

function SectionSheet({ desktop, onClose }: { desktop: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return createPortal(
    <dialog ref={ref} className={styles.sheet} aria-labelledby="sections-title" data-nodrag data-lenis-prevent
      onCancel={onClose} onClick={e => {
        const box = e.currentTarget.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) onClose();
      }}>
      <p className={styles.kicker}><span className={styles.dash} aria-hidden />Aidan Lynde</p>
      <h2 id="sections-title" className={styles.title}>Jump to a section</h2>
      <ul className={styles.places}>
        {CHECKPOINTS.map(c => (
          <li key={c.id}>
            <button type="button" onClick={() => { onClose(); scrollToChapter(c.chapter); }}>
              <span className={styles.name}>{c.section}</span>
              <span className={styles.blurb}>{c.name}</span>
              <span className={styles.arrow} aria-hidden>→</span>
            </button>
          </li>
        ))}
      </ul>
      {!desktop && <p className={styles.text}>To walk, ride or fly through the Alps, open Explore on a computer with a keyboard.</p>}
      <button type="button" className={styles.close} onClick={onClose}>Keep scrolling</button>
    </dialog>,
    document.body,
  );
}
