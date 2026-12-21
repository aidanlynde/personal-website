'use client';
// Native sticky panels keep scrolling independently of the WebGL frame rate.
// Only free-standing labels use a timed reveal and adapt to the print underneath.
import { useEffect, useRef, useState } from 'react';
import { CHAPTERS, PERSON } from './chapters';
import { layout } from './progress';
import { AboutCard, Clock, ProjectsCard, SummitCards, ToolsCard, TravelCard, VideosCard } from './cards';
import { commands } from '@/game/store';
import SeasonFace from './SeasonFace';
import { useExploreShortcut } from '@/game/ui/ExploreEntry';
import styles from './overlay.module.css';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** One viewport height in px, stable across mobile URL-bar show/hide (which would otherwise jolt the layout). */
let unitPx = 0;
export const scrollUnit = () => unitPx || (typeof window === 'undefined' ? 800 : innerHeight);

export type Season = 'summer' | 'winter';
export const SEASON_EVENT = 'journey:season';
export function initialSeason(): Season {
  if (typeof window === 'undefined') return 'winter';
  const q = new URLSearchParams(location.search).get('season');
  if (q === 'winter' || q === 'summer') return q;
  try { return localStorage.getItem('journey-season') === 'summer' ? 'summer' : 'winter'; } catch { return 'winter'; }
}

const { starts, gaps, max } = layout(CHAPTERS);

function SeasonToggle({ season, setSeason }: { season: Season; setSeason: (s: Season) => void }) {
  const pick = (s: Season) => {
    setSeason(s);
    try { localStorage.setItem('journey-season', s); } catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent(SEASON_EVENT, { detail: s }));
  };
  return (
    <div className={styles.season} role="radiogroup" aria-label="Season">
      {(['summer', 'winter'] as Season[]).map((s) => (
        <button key={s} type="button" role="radio" aria-checked={season === s} className={season === s ? styles.seasonOn : ''} aria-label={s === 'summer' ? 'Summer' : 'Winter'}
          title={s === 'summer' ? 'Summer' : 'Winter'} onClick={() => pick(s)}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" shapeRendering="crispEdges" aria-hidden>
            {s === 'summer' ? (
              <path d="M8 0h2v3H8zM8 15h2v3H8zM0 8h3v2H0zM15 8h3v2h-3zM2 2h2v2H2zM14 2h2v2h-2zM2 14h2v2H2zM14 14h2v2h-2zM7 4h4v1h2v2h1v4h-1v2h-2v1H7v-1H5v-2H4V7h1V5h2z" />
            ) : [0, 90, 180, 270].map(angle => (
              <path key={angle} transform={`rotate(${angle} 9 9)`} d="M8 0h2v4h1V2h2v2h-1v1h-2v4H8V5H6V4H5V2h2v2h1zM4 4h2v2H4zM6 6h2v2H6z" />
            ))}
          </svg>
        </button>
      ))}
    </div>
  );
}

export default function Overlay() {
  const desktop = useExploreShortcut();
  const continueButton = useRef<HTMLButtonElement>(null);
  const [season, setSeason] = useState<Season>('winter');
  useEffect(() => { setSeason(initialSeason()); }, []);
  const root = useRef<HTMLDivElement>(null);
  const hudNo = useRef<HTMLSpanElement>(null);
  const hudLabel = useRef<HTMLSpanElement>(null);
  const rail = useRef<HTMLSpanElement>(null);

  // smooth scroll, chapter variables, HUD and rail
  useEffect(() => {
    const el = root.current!;
    const secs = Array.from(el.querySelectorAll<HTMLElement>('[data-chapter]'));
    const setUnit = () => {
      const h = innerHeight;
      // ignore small height-only changes (mobile URL bar); take everything else
      if (!unitPx || Math.abs(h - unitPx) > 140 || !matchMedia('(pointer: coarse)').matches) unitPx = h;
      document.documentElement.style.setProperty('--jvh', `${unitPx / 100}px`);
    };
    setUnit();
    let lastActive = -1, reading = false;
    const shown = secs.map((_, i) => i === 0);
    const update = () => {
      const y = (Math.max(0, scrollY) / scrollUnit()) * 100;
      el.toggleAttribute('data-scrolled', scrollY > 4);
      let active = 0;
      secs.forEach((s, i) => {
        const c = CHAPTERS[i], s0 = starts[i];
        // Make readers interactive on entry, but only hand vertical wheel
        // and touch scrolling to a tall reader once it has reached its pin.
        const a = i === 0 ? -Infinity : s0 - (c.card ? 76 : 34);
        const b = s0 + c.read * (c.hide ?? 1) + (c.card ? 65 : 14);
        if (c.card) s.toggleAttribute('data-pinned', y >= s0 - .1 && y <= s0 + c.read + .1);
        const h = 7; // hysteresis, in viewport-height percent
        const on = shown[i] ? y > a - h && y < b + h : y >= a && y <= b;
        const inactive = !on || !!document.documentElement.dataset.jmode || (!c.card && document.documentElement.hasAttribute('data-jcatchup'));
        if (s.inert !== inactive) s.inert = inactive;
        if (on !== shown[i]) {
          shown[i] = on;
          s.dataset.shown = on ? '1' : '0';
        }
        if (y >= s0 - (c.card ? 76 : 60)) active = i;
      });
      // the scene softens behind a card while you read it (not behind place names: there the view is the point)
      const r = CHAPTERS.some((c, i) => c.card && y >= starts[i] - 48 && y <= starts[i] + c.read + 30);
      if (r !== reading) { reading = r; if (r) document.documentElement.dataset.jread = '1'; else delete document.documentElement.dataset.jread; }
      if (active !== lastActive) {
        lastActive = active;
        const c = CHAPTERS[active];
        if (hudNo.current) hudNo.current.textContent = c.n ?? '';
        if (hudLabel.current) hudLabel.current.textContent = active ? c.label : '';
      }
      if (rail.current) rail.current.style.transform = `scaleY(${clamp01(y / max).toFixed(4)})`;
    };
    // Leave all manual gestures native. Only the explicit down arrow
    // needs a timed flight. Any user input takes over immediately.
    let flight = 0;
    const cancel = () => cancelAnimationFrame(flight);
    const advance = () => {
      cancel();
      const start = performance.now(), from = scrollY;
      const target = (starts[1] + 4) * scrollUnit() / 100;
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const tick = (now: number) => {
        const t = reduce ? 1 : clamp01((now - start) / 2650);
        scrollTo(0, from + (target - from) * t*t*(3-2*t));
        if (t < 1) flight = requestAnimationFrame(tick);
        else { update(); secs[1].focus({ preventScroll: true }); }
      };
      flight = requestAnimationFrame(tick);
    };
    const cue = continueButton.current;
    cue?.addEventListener('click', advance);
    const interrupts = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    interrupts.forEach(type => addEventListener(type, cancel, { passive: true }));
    const onResize = () => {
      const progress = scrollY / scrollUnit();
      const old = scrollUnit();
      setUnit();
      if (old !== scrollUnit() && !document.documentElement.dataset.jmode) {
        cancel();
        scrollTo(0, progress * scrollUnit());
      }
      update();
    };
    // Explore mode holds the page still; leaving it puts the scroll back where the journey resumes
    const onMode = (e: Event) => {
      const m = (e as CustomEvent<string>).detail;
      cancel();
      if (m !== 'explore') {
        requestAnimationFrame(() => el.querySelector<HTMLElement>('[data-chapter][data-shown="1"]:not([inert])')?.focus({ preventScroll: true }));
      }
      update();
    };
    const onScrollTo = (e: Event) => {
      const px = (e as CustomEvent<number>).detail;
      cancel();
      scrollTo(0, px);
      update();
    };
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', onResize);
    addEventListener('journey:mode', onMode);
    addEventListener('journey:visibility', update);
    addEventListener('journey:scrollTo', onScrollTo);
    update();
    return () => {
      delete document.documentElement.dataset.jread;
      cue?.removeEventListener('click', advance);
      cancel();
      interrupts.forEach(type => removeEventListener(type, cancel));
      removeEventListener('scroll', update);
      removeEventListener('resize', onResize);
      removeEventListener('journey:mode', onMode);
      removeEventListener('journey:visibility', update);
      removeEventListener('journey:scrollTo', onScrollTo);
    };
  }, []);

  // tone sampler: read the print under each free-standing piece of type and pick ink or paper for it
  useEffect(() => {
    const W = 64, H = 40;
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const ctx = off.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    let lastY = NaN, lastWidth = 0, lastHeight = 0, settledAt = 0;
    const id = setInterval(() => {
      if (document.hidden || document.documentElement.dataset.jmode) { lastY = NaN; return; }
      // Reading WebGL back into a 2D canvas synchronizes the GPU. Sample only when
      // the scene changes and for the short time the camera takes to settle.
      if (lastY !== scrollY || innerWidth !== lastWidth || innerHeight !== lastHeight) {
        lastY = scrollY; lastWidth = innerWidth; lastHeight = innerHeight;
        settledAt = performance.now();
      }
      const still = performance.now() - settledAt;
      if (still < 250 || still > 2500 || document.documentElement.hasAttribute('data-jcatchup')) return;
      const gl = document.querySelector<HTMLCanvasElement>('main[data-journey] [data-terrain] canvas');
      if (!gl || !gl.width) return;
      try { ctx.drawImage(gl, 0, 0, W, H); } catch { return; }
      const px = ctx.getImageData(0, 0, W, H).data;
      const vw = innerWidth, vh = innerHeight;
      document.querySelectorAll<HTMLElement>('[data-tone]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh || r.width === 0) return;
        const x0 = Math.max(0, Math.floor((r.left / vw) * W)), x1 = Math.min(W - 1, Math.ceil((r.right / vw) * W));
        const y0 = Math.max(0, Math.floor((r.top / vh) * H)), y1 = Math.min(H - 1, Math.ceil((r.bottom / vh) * H));
        let sum = 0, n = 0;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const k = (y * W + x) * 4;
          sum += (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
          n++;
        }
        if (!n) return;
        const lum = sum / n, cur = el.dataset.tone;
        // ink reads better than paper on mid tones, so paper only over genuinely dark print. Hysteresis, and a
        // change has to hold for two samples in a row, so type on a borderline tone never flickers.
        const next = lum < 0.36 ? 'dark' : lum > 0.44 ? 'light' : cur || 'light';
        if (next === cur) { delete el.dataset.toneNext; return; }
        if (el.dataset.toneNext === next) { el.dataset.tone = next; delete el.dataset.toneNext; } else el.dataset.toneNext = next;
      });
    }, 180);
    const invalidate = () => { lastY = NaN; };
    addEventListener(SEASON_EVENT, invalidate);
    addEventListener('pointerup', invalidate);
    return () => {
      clearInterval(id);
      removeEventListener(SEASON_EVENT, invalidate);
      removeEventListener('pointerup', invalidate);
    };
  }, []);

  const chapter = (i: number, cls: string, children: React.ReactNode) => {
    const c = CHAPTERS[i];
    return [
      gaps[i] > 0 && <div key={`${c.id}-gap`} aria-hidden style={{ height: `calc(var(--jvh, 1svh) * ${gaps[i]})` }} />,
      <section
        key={c.id}
        tabIndex={-1}
        data-chapter={c.id}
        data-shown={i === 0 ? '1' : undefined}
        data-reader={c.card ? '' : undefined}
        aria-label={c.label}
        className={`${styles.chapter} ${styles[cls] ?? ''}`}
        style={{ height: `calc(var(--jvh, 1svh) * ${c.read + 100})` }}
      >
        <div className={styles.pin}>
          {c.card ? <div className={styles.reader}>{children}</div> : children}
        </div>
      </section>,
    ];
  };

  return (
    <div ref={root} className={styles.overlay}>
      <picture className={styles.openingScene}>
        <source media="(orientation: portrait)" srcSet={`/journey/${season}-portrait.webp`} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" fetchPriority="high" src={`/journey/${season}-landscape.webp`} />
      </picture>
      <div className={styles.hud}>
        <span className={styles.hudLabel} data-tone="light" data-tour-only="collapse" aria-hidden>
          <span ref={hudNo} className={styles.no} />
          <span ref={hudLabel} />
        </span>
        <SeasonToggle season={season} setSeason={setSeason} />
      </div>
      <div className={styles.rail} data-tone="light" data-tour-only aria-hidden>
        <span ref={rail} className={styles.railFill} />
        {starts.slice(1).map((s, i) => <i key={i} style={{ top: `${(s / max) * 100}%` }} />)}
      </div>

      {chapter(0, 'cTitle', (
        <>
          <header className={styles.title}>
            <p className={styles.meta}><span className={styles.chip}>46.015° N · 7.801° E</span><span className={styles.chip}>Stellisee, Zermatt · 2 538 m</span></p>
            <h1 className={styles.display} data-tone="light">
              <span><span>{PERSON.name[0]}</span><span>{PERSON.name[1]}</span></span>
              <SeasonFace season={season} />
            </h1>
            <p className={styles.role}><span className={styles.chip}>{PERSON.role}</span></p>
          </header>
          <button type="button" ref={continueButton} data-nodrag className={`${styles.sign} ${styles.scroll}`}>
            Scroll to continue <span className={styles.arrow} aria-hidden>↓</span>
          </button>
        </>
      ))}

      {chapter(1, 'cAbout', <AboutCard />)}

      {chapter(2, 'cTravel', <TravelCard />)}

      {chapter(3, 'cZermatt', (
        <div className={styles.place}>
          <p className={styles.meta}><span className={styles.chip}>03</span><span className={styles.chip}>Valais · 1 608 m · <Clock tz="Europe/Zurich" /></span></p>
          <h2 className={styles.display} data-tone="light">Zermatt</h2>
        </div>
      ))}

      {chapter(4, 'cWork', <ProjectsCard />)}

      {chapter(5, 'cWork', <VideosCard />)}

      {chapter(6, 'cWork', <ToolsCard />)}

      {chapter(7, 'cHut', (
        <div className={styles.place}>
          <p className={styles.meta}><span className={styles.chip}>07</span><span className={styles.chip}>Hörnlihütte · 3 260 m</span></p>
          <h2 className={styles.display} data-tone="light">Hörnli Hut</h2>
        </div>
      ))}

      {chapter(8, 'cRidge', (
        <div className={styles.quote}>
          <p className={styles.meta}><span className={styles.chip}>08</span><span className={styles.chip}>Hörnli ridge · 1 200 m to go</span></p>
          <p className={styles.quoteText} data-tone="light">The last stretch is the one you remember.</p>
        </div>
      ))}

      {chapter(9, 'cSummit', (
        <div className={styles.summit}>
          <div className={styles.summitHead}>
            <p className={styles.meta}><span className={styles.chip}>09</span><span className={styles.chip}>Matterhorn · 4 478 m</span></p>
            <h2 className={styles.display} data-tone="light">Summit</h2>
          </div>
          <SummitCards />
          {desktop && <button className={styles.play} data-nodrag type="button" onClick={() => commands.send({ type: 'enter', fly: true })}>
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" fill="currentColor" shapeRendering="crispEdges">
              <path d="M13 1h4v4h-4zM9 5h4v3h2v1h4v2h-5v-1h-2V9h-2v2h3v4h-2v-2H6V9h1V7h2z"/>
              <path fill="#466580" d="M1 5h3v1h3v2H4V7H1zM3 9h3v1H3zM9 15h4v2H9zM1 13h3v1h3v1h2v2h3v1h4v1h3v-2h2v3h-2v1h-4v-1h-3v-1H9v-1H6v-1H4v-1H1z"/>
            </svg>
            Play my open-world sports game ↗
          </button>}
        </div>
      ))}
    </div>
  );
}
