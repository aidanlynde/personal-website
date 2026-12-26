'use client';
// The page over the /journey canvas. The picture carries one huge word, printed behind the mountains; the reading sits
// on plain paper below it, and the paper's torn edge is the trail's real elevation profile, which is also the
// navigation. One scroll, swipe or key press flies to the next stop.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '@/game/store';
import { useExploreShortcut } from '@/game/ui/ExploreEntry';
import { CHAPTERS, tour } from './chapters';
import Profile, { type ProfileHandle } from './Profile';
import SeasonFace from './SeasonFace';
import Sheet, { type SheetView } from './Sheet';
import { WheelSteps } from './progress';
import { useStops } from './stops';
import { drawWord, setWord, word as printed } from './words';
import styles from './tour.module.css';

export type Season = 'summer' | 'winter';
export const SEASON_EVENT = 'journey:season';
export function initialSeason(): Season {
  if (typeof window === 'undefined') return 'winter';
  const q = new URLSearchParams(location.search).get('season');
  if (q === 'winter' || q === 'summer') return q;
  try { return localStorage.getItem('journey-season') === 'summer' ? 'summer' : 'winter'; } catch { return 'winter'; }
}

/** the reading fades in once the flight is this close to its stop */
const NEAR = 0.2;
/** React 18 passes `inert` through only as a string */
const off = (yes: boolean): Record<string, string> => (yes ? { inert: '' } : {});
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Would this element, or something around it inside the page, scroll that way itself? */
function scrolls(from: EventTarget | null, dir: number, root: HTMLElement) {
  for (let el = from instanceof Element ? from : null; el && el !== root; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1) continue;
    const o = getComputedStyle(el).overflowY;
    if (o !== 'auto' && o !== 'scroll') continue;
    if (dir > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
  }
  return false;
}

export default function Overlay() {
  const desktop = useExploreShortcut();
  const exploring = useGame((s) => s.mode !== 'tour');
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const profile = useRef<ProfileHandle>(null);
  /** the stop whose reading is up, or -1 in the air */
  const [shown, setShown] = useState(0);
  /** the stop we are at or heading for */
  const [target, setTarget] = useState(0);
  const [sheet, setSheet] = useState<SheetView | null>(null);
  const [season, setSeason] = useState<Season>('winter');
  const [view, setView] = useState<{ w: number; h: number; font: string } | null>(null);
  const [said, setSaid] = useState('');
  const blocked = useRef(false);
  blocked.current = exploring || !!sheet;

  /** fly there because someone chose it, so it goes in the history */
  const go = useCallback((index: number) => {
    if (index !== tour.target) history.pushState(null, '', address(index));
    tour.fly(index);
  }, []);
  const stops = useStops({ go, open: setSheet, desktop: !!desktop, near: target });

  // follow the tour: every frame while flying, not at all at rest
  useEffect(() => {
    let frame = 0, last = -2;
    const follow = () => {
      frame = 0;
      const { pos, done } = tour.at(performance.now());
      // passing a stop on the way to another never flashes its reading up
      const at = Math.abs(pos - tour.target) < NEAR ? tour.target : -1;
      if (at !== last) { last = at; setShown(at); }
      profile.current?.move(pos);
      if (!done) { frame = requestAnimationFrame(follow); return; }
      if (tour.flight) tour.jump(tour.target);
      const c = CHAPTERS[tour.target];
      setSaid(`${c.label}, stop ${tour.target + 1} of ${CHAPTERS.length}`);
      if (location.hash.slice(1) !== c.slug) history.replaceState(null, '', address(tour.target));
    };
    const changed = () => { setTarget(tour.target); if (!frame) frame = requestAnimationFrame(follow); };
    const fromHash = () => {
      const i = CHAPTERS.findIndex((c) => c.slug === location.hash.slice(1));
      return i < 0 ? 0 : i;
    };
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const setCalm = () => { tour.reduced = calm.matches; };
    setCalm();
    tour.jump(fromHash());
    setTarget(tour.target); setShown(tour.target);
    const stop = tour.subscribe(changed);
    changed();
    const back = () => { if (!document.documentElement.dataset.jmode && fromHash() !== tour.target) tour.fly(fromHash()); };
    calm.addEventListener('change', setCalm);
    addEventListener('popstate', back);
    addEventListener('hashchange', back);
    return () => {
      stop(); cancelAnimationFrame(frame);
      calm.removeEventListener('change', setCalm);
      removeEventListener('popstate', back); removeEventListener('hashchange', back);
    };
  }, []);

  // one gesture, one stop
  useEffect(() => {
    const el = root.current!, wheel = new WheelSteps();
    const step = (dir: number) => {
      if (!tour.step(dir) && !tour.flight && !tour.reduced) {
        // the end of the trail: lean and come back
        scene.current?.animate([{ translate: '0' }, { translate: `0 ${-dir * 14}px` }, { translate: '0' }], { duration: 260, easing: 'ease-out' });
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (blocked.current || e.ctrlKey) return;
      const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1);
      if (scrolls(e.target, Math.sign(px), el)) { wheel.swallow(px, e.timeStamp); return; }
      e.preventDefault();
      const dir = wheel.feed(px, e.timeStamp, !!tour.flight);
      if (dir) step(dir);
    };
    // Touch events keep coming while the browser scrolls a long text, so a swipe that began there stays there.
    let touch: { id: number; x: number; y: number; up: boolean; down: boolean } | null = null;
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      touch = blocked.current || e.touches.length > 1 ? null
        : { id: t.identifier, x: t.clientX, y: t.clientY, up: scrolls(e.target, -1, el), down: scrolls(e.target, 1, el) };
    };
    const move = (e: TouchEvent) => {
      const t = touch && Array.from(e.changedTouches).find((c) => c.identifier === touch!.id);
      if (!touch || !t) return;
      const dx = touch.x - t.clientX, dy = touch.y - t.clientY;
      if (Math.abs(dy) < 36 || Math.abs(dy) < Math.abs(dx) * 1.2) return;
      const busy = dy > 0 ? touch.down : touch.up;
      touch = null;
      if (!busy) step(Math.sign(dy));
    };
    const up = () => { touch = null; };
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (blocked.current || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || t.closest('input, textarea, select, [contenteditable], dialog')) return;
      const dir = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key] ?? (e.key === ' ' && !t.closest('button, a') ? (e.shiftKey ? -1 : 1) : 0);
      if (e.key === 'Home') tour.fly(0);
      else if (e.key === 'End') tour.fly(tour.last);
      else if (dir && !scrolls(t, dir, el)) step(dir);
      else return;
      e.preventDefault();
    };
    addEventListener('wheel', onWheel, { passive: false });
    addEventListener('touchstart', down, { passive: true });
    addEventListener('touchmove', move, { passive: true });
    addEventListener('touchend', up);
    addEventListener('touchcancel', up);
    addEventListener('keydown', key);
    return () => {
      removeEventListener('wheel', onWheel);
      removeEventListener('touchstart', down); removeEventListener('touchmove', move);
      removeEventListener('touchend', up); removeEventListener('touchcancel', up);
      removeEventListener('keydown', key);
    };
  }, []);

  useEffect(() => { setSeason(initialSeason()); }, []);
  useEffect(() => { if (exploring) setSheet(null); }, [exploring]);
  useEffect(() => {
    const d = document.documentElement.dataset;
    if (sheet) d.jread = '1'; else delete d.jread;
    return () => { delete d.jread; };
  }, [sheet]);

  // the lettering needs the size of the picture and the real font
  useIsoLayoutEffect(() => {
    const el = scene.current!;
    const font = getComputedStyle(el).getPropertyValue('--font-word');
    let live = true;
    const measure = () => { if (live && el.clientWidth && el.clientHeight) setView({ w: el.clientWidth, h: el.clientHeight, font }); };
    const watch = new ResizeObserver(measure);
    document.fonts.load(`900 100px ${font}`).catch(() => {}).then(() => { if (live) watch.observe(el); });
    return () => { live = false; watch.disconnect(); };
  }, []);

  const current = shown < 0 ? target : shown;
  const big = stops[current].word;
  const setting = useMemo(() => view && setWord(big, view.w, view.h, view.font), [big, view]);
  // print it: new lettering starts its rise over, the same lettering keeps its place
  useEffect(() => {
    if (!setting || !view || shown < 0) { printed.on = false; return; }
    drawWord(setting, view.w, view.h, view.font);
    if (!printed.on || printed.text !== big.lines.join(' ')) printed.at = performance.now();
    printed.text = big.lines.join(' ');
    printed.on = true;
  }, [setting, view, shown, big]);
  useEffect(() => () => { printed.on = false; }, []);

  const swap = () => {
    const next = season === 'winter' ? 'summer' : 'winter';
    setSeason(next);
    try { localStorage.setItem('journey-season', next); } catch { /* private mode */ }
    dispatchEvent(new CustomEvent(SEASON_EVENT, { detail: next }));
  };

  return (
    <div ref={root} className={styles.tour} data-tour-only {...off(exploring)}>
      <picture className={styles.opening}>
        <source media="(orientation: portrait)" srcSet={`/journey/${season}-portrait.webp`} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" fetchPriority="high" src={`/journey/${season}-landscape.webp`} />
      </picture>

      <div ref={scene} className={styles.scene}>
        <button type="button" className={styles.season} onClick={swap} title={season === 'winter' ? 'Switch to summer' : 'Switch to winter'}
          aria-label={season === 'winter' ? 'Winter. Switch to summer' : 'Summer. Switch to winter'}>
          <SeasonFace season={season} />
        </button>
      </div>

      {stops.map((s, i) => {
        const on = shown === i, Heading = i === 0 ? 'h1' : 'h2';
        const set = i === current ? setting : null;
        return (
          <section key={CHAPTERS[i].id} data-chapter={CHAPTERS[i].id} className={styles.stop} data-on={on} {...off(!on)} aria-label={CHAPTERS[i].label}>
            <Heading className={styles.word} style={set ? { fontSize: set.size, left: set.left, top: set.top, lineHeight: set.leading } : undefined}>
              {(set?.lines ?? s.word.lines).map((l) => <span key={l}>{l} </span>)}
            </Heading>
            {s.scene}
            <div className={styles.foot} data-nodrag data-kind={s.kind}>{s.foot}</div>
          </section>
        );
      })}

      <Profile ref={profile} current={target} go={go} />
      <p role="status" className={styles.quiet}>{said}</p>
      <Sheet view={sheet} show={setSheet} />
    </div>
  );
}

const address = (index: number) => location.pathname + location.search + (CHAPTERS[index].slug && '#' + CHAPTERS[index].slug);
