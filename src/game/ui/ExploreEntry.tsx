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

/** Scroll the tour to a chapter's start (the panel pins there), the way the tour's own long jumps go. */
export function scrollToChapter(id: string) {
  const i = CHAPTERS.findIndex((c) => c.id === id);
  if (i < 0) return;
  // one scroll unit is the overlay's stable viewport height (--jvh is a hundredth of it)
  const unit = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--jvh')) * 100 || innerHeight;
  dispatchEvent(new CustomEvent('journey:scrollTo', { detail: ((starts[i] + 4) / 100) * unit }));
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
    if (!desktop || !touring) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyE' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      enter();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [desktop, touring, enter]);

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
        Explore
        {desktop && <kbd className={styles.kbd}>E</kbd>}
      </button>
      {teaser && (
        <button type="button" className={styles.teaser} onClick={enter}>
          New · walk, ride and ski the map yourself
        </button>
      )}
      {sheet && <PhoneSheet onClose={() => setSheet(false)} />}
    </span>
  );
}

/** Phones and touch screens: the game needs a keyboard, but the checkpoints are still one tap away in the tour. */
function PhoneSheet({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => { removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  const go = (chapter: string) => { onClose(); scrollToChapter(chapter); };
  return createPortal(
    <div className={styles.backdrop} onClick={onClose} data-nodrag data-lenis-prevent>
      <div
        ref={ref}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="explore-sheet-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <p className={styles.kicker}><span className={styles.dash} aria-hidden />Explore mode</p>
        <h2 id="explore-sheet-title" className={styles.title}>Made for a keyboard</h2>
        <p className={styles.text}>
          Explore is a small game in this map: walk, mountain bike, ski, ride the lifts and fly a paraglider off the
          Matterhorn. It needs a keyboard, so open this page on a computer to play.
        </p>
        <p className={styles.label}>Jump to a chapter</p>
        <ul className={styles.places}>
          {CHAPTERS.map((ch) => {
            // the chapters that are places in the game, in the tour's order, with the checkpoint's line about them
            const c = CHECKPOINTS.find((x) => x.chapter === ch.id);
            if (!c) return null;
            const line = c.blurb.split(': ').pop() ?? '';
            return (
              <li key={c.id}>
                <button type="button" onClick={() => go(ch.id)}>
                  <span className={styles.no}>{ch.n ?? ''}</span>
                  <span className={styles.name}>{ch.label}</span>
                  <span className={styles.blurb}>{line.charAt(0).toUpperCase() + line.slice(1)}</span>
                  <span className={styles.arrow} aria-hidden>→</span>
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className={styles.close} onClick={onClose}>Keep scrolling</button>
      </div>
    </div>,
    document.body,
  );
}
