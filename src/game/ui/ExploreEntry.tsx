'use client';
import { useEffect, useState } from 'react';
import { commands, useGame } from '../store';

// a computer: a mouse or trackpad (phones and tablets without one report a coarse pointer and no hover). Any window
// from 520 px wide plays: the browser panes and half-screen windows people actually use are often under 900
const DESKTOP = '(hover: hover) and (pointer: fine) and (min-width: 520px)';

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

const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable]');

/** Keep Explore available from any chapter without advertising it before the summit. */
export function useExploreShortcut() {
  const desktop = useDesktop();
  const touring = useGame(s => s.mode === 'tour');
  useEffect(() => {
    if (!desktop || !touring) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyE' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      commands.send({ type: 'enter' });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [desktop, touring]);
  return desktop;
}
