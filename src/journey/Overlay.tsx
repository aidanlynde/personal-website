'use client';
// The page over the /journey canvas. The landscape has the whole window. Each stop has one huge word, printed behind the
// mountains, and a few lines that sit in the valley mist. Word, text, mist and camera all follow the tour's one
// position, so they drift in and out together. One scroll, swipe or key press glides to the next stop.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useGame } from '@/game/store';
import { useExploreShortcut } from '@/game/ui/ExploreEntry';
import { CHAPTERS, tour } from './chapters';
import Profile, { type ProfileHandle } from './Profile';
import SeasonFace from './SeasonFace';
import Sheet, { type SheetView } from './Sheet';
import { WheelSteps } from './progress';
import { useStops } from './stops';
import { drawWord, mist, setWord, word as printed } from './words';
import styles from './tour.module.css';

export type Season = 'summer' | 'winter';
export const SEASON_EVENT = 'journey:season';
export function initialSeason(): Season {
  if (typeof window === 'undefined') return 'winter';
  const q = new URLSearchParams(location.search).get('season');
  if (q === 'winter' || q === 'summer') return q;
  try { return localStorage.getItem('journey-season') === 'summer' ? 'summer' : 'winter'; } catch { return 'winter'; }
}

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
  /** the stop whose reading can be used, or -1 in the air */
  const [shown, setShown] = useState(0);
  /** the stop whose word is on the press */
  const [near, setNear] = useState(0);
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
    let frame = 0, last = -2, close = -1, told = -1;
    const parts = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-chapter]'));
    const follow = () => {
      frame = 0;
      const now = performance.now(), { pos, done } = tour.at(now), v = tour.view(now);
      parts.forEach((el, i) => {
        const here = i === v.stop ? v.here : 0;
        if (!here && el.style.visibility === 'hidden') return;
        el.style.visibility = here ? 'visible' : 'hidden';
        el.style.setProperty('--here', here.toFixed(4));
        el.style.setProperty('--off', v.off.toFixed(4));
      });
      root.current!.style.setProperty('--calm', v.here.toFixed(3));
      const at = v.here > 0.5 ? v.stop : -1;
      if (at !== last) { last = at; setShown(at); }
      if (v.stop !== close && (v.stop === tour.target || v.here > 0)) { close = v.stop; setNear(v.stop); }
      profile.current?.move(pos);
      if (at === tour.target && told !== at) {
        told = at;
        const c = CHAPTERS[at];
        setSaid(`${c.label}, stop ${at + 1} of ${CHAPTERS.length}`);
        if (location.hash.slice(1) !== c.slug) history.replaceState(null, '', address(at));
      }
      if (!done) frame = requestAnimationFrame(follow);
      else if (tour.flight) tour.jump(tour.target);
    };
    const changed = () => { setTarget(tour.target); if (tour.target !== told) told = -1; if (!frame) frame = requestAnimationFrame(follow); };
    const fromHash = () => {
      const i = CHAPTERS.findIndex((c) => c.slug === location.hash.slice(1));
      return i < 0 ? 0 : i;
    };
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const setCalm = () => { tour.reduced = calm.matches; };
    setCalm();
    tour.jump(fromHash());
    setTarget(tour.target); setShown(tour.target); setNear(tour.target);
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
      if (!tour.step(dir) && !tour.travelling(performance.now()) && !tour.reduced) {
        // the end of the trail: lean and come back
        scene.current?.animate([{ translate: '0' }, { translate: `0 ${-dir * 14}px` }, { translate: '0' }], { duration: 520, easing: 'cubic-bezier(.3, 0, .2, 1)' });
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (blocked.current || e.ctrlKey) return;
      const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1);
      if (scrolls(e.target, Math.sign(px), el)) { wheel.swallow(px, e.timeStamp); return; }
      e.preventDefault();
      const dir = wheel.feed(px, e.timeStamp, tour.heading(performance.now()));
      if (dir) step(dir);
    };
    // The view follows the finger, and letting go either carries on to the next stop or settles back. Touch events keep
    // coming while the browser scrolls something itself, so a swipe that began on such a thing stays there.
    let touch: { id: number; x: number; y: number; at: number; dy: number; speed: number; held: boolean; up: boolean; down: boolean; heading: number } | null = null;
    const down = (e: TouchEvent) => {
      if (touch?.held) tour.fly(tour.target);
      const t = e.touches[0];
      touch = blocked.current || e.touches.length > 1 ? null
        : { id: t.identifier, x: t.clientX, y: t.clientY, at: e.timeStamp, dy: 0, speed: 0, held: false, heading: tour.heading(performance.now()), up: scrolls(e.target, -1, el), down: scrolls(e.target, 1, el) };
    };
    const move = (e: TouchEvent) => {
      const t = touch && Array.from(e.changedTouches).find((c) => c.identifier === touch!.id);
      if (!touch || !t) return;
      const dx = touch.x - t.clientX, dy = touch.y - t.clientY;
      if (!touch.held) {
        if (Math.abs(dx) > 12 && Math.abs(dx) * 1.2 > Math.abs(dy)) { touch = null; return; }
        if (Math.abs(dy) < 8) return;
        if (dy > 0 ? touch.down : touch.up) { touch = null; return; }
        touch.held = true;
      }
      const dt = Math.max(1, e.timeStamp - touch.at);
      touch.speed = touch.speed * 0.4 + ((dy - touch.dy) / dt) * 0.6;
      touch.dy = dy; touch.at = e.timeStamp;
      // a swipe the way we are already flying must not hurry the flight
      if (Math.sign(dy) !== touch.heading) tour.drag((dy / innerHeight) * 0.6);
    };
    const up = (e: TouchEvent) => {
      const t = touch;
      touch = null;
      if (!t?.held) return;
      const flick = e.timeStamp - t.at < 90 ? t.speed : 0; // px per ms
      const dir = Math.sign(t.dy);
      const goes = e.type === 'touchend' && (Math.abs(t.dy) > 48 || Math.abs(flick) > 0.35) && flick * dir > -0.15;
      // one swipe at a time: another in the same direction waits until we have arrived
      if (!goes || dir === t.heading || !tour.step(dir)) tour.fly(tour.target);
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (blocked.current || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || t.closest('input, textarea, select, [contenteditable], dialog')) return;
      const dir = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key] ?? (e.key === ' ' && !t.closest('button, a') ? (e.shiftKey ? -1 : 1) : 0);
      if (e.repeat && tour.heading(performance.now())) { if (dir) e.preventDefault(); return; }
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

  const current = near;
  const big = stops[current].word, wide = stops[current].wide;
  const setting = useMemo(() => view && setWord(big, view.w, view.h, view.font), [big, view]);
  useEffect(() => {
    if (!setting || !view) return;
    drawWord(setting, view.w, view.h, view.font);
    const text = big.lines.join(' ');
    // other lettering at the same stop rises on its own; between stops the flight does it
    if (printed.stop === current && printed.text !== text) printed.at = performance.now();
    printed.text = text;
    printed.stop = current;
  }, [setting, view, big, current]);
  useEffect(() => () => { printed.stop = -1; }, []);
  // the mist is as deep as the reading
  useIsoLayoutEffect(() => {
    mist.wide = wide ? 1 : 0;
    const el = root.current?.querySelector<HTMLElement>(`[data-chapter="${CHAPTERS[current].id}"] [data-reading]`);
    if (!el || !view) return;
    // pictures in one row stand clear of it; only their captions need it
    const deep = wide === 'pictures' && view.w > view.h ? 0.62 : 1;
    const read = () => { mist.top = Math.min(0.72, Math.max(0.26, ((view.h - el.offsetTop + 24) / view.h) * deep)); };
    const watch = new ResizeObserver(read);
    watch.observe(el); read();
    return () => watch.disconnect();
  }, [current, view, wide]);

  // where each stop's reading begins, for the pictures that stand above it on a phone (--read, tour.module.css)
  useIsoLayoutEffect(() => {
    const says = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-reading]'));
    const watch = new ResizeObserver(() => says.forEach((el) => el.parentElement!.style.setProperty('--read', `${el.offsetTop}px`)));
    says.forEach((el) => watch.observe(el));
    watch.observe(scene.current!);
    return () => watch.disconnect();
  }, []);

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
        <source media="(min-aspect-ratio: 7/4)" srcSet={`/journey/${season}-wide.webp`} />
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
        const below = view ? { '--word': `${setWord(s.word, view.w, view.h, view.font).bottom.toFixed(1)}px` } as CSSProperties : undefined;
        return (
          <section key={CHAPTERS[i].id} data-chapter={CHAPTERS[i].id} className={styles.stop} style={below} data-on={on} {...off(!on)} aria-label={CHAPTERS[i].label}>
            <div className={styles.sky}>
              {/* in the HTML the name is set by the stylesheet (.first), just as setWord will set it */}
              <Heading className={`${styles.word} ${i || set ? '' : styles.first}`} style={set ? { fontSize: set.size, left: set.left, top: set.top, lineHeight: set.leading } : undefined}>
                {(set?.lines ?? (i ? s.word.lines : s.word.tall!)).map((l) => <span key={l}>{l} </span>)}
              </Heading>
            </div>
            {s.scene}
            <div className={styles.say} data-reading data-wide={!!s.wide} data-nodrag>{s.say}</div>
          </section>
        );
      })}

      <Profile ref={profile} current={near} go={go} />
      <p role="status" className={styles.quiet}>{said}</p>
      <Sheet view={sheet} show={setSheet} />
    </div>
  );
}

const address = (index: number) => location.pathname + location.search + (CHAPTERS[index].slug && '#' + CHAPTERS[index].slug);
