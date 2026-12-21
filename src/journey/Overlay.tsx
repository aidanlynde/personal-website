'use client';
// The editorial layer over the canvas. Each chapter is a spacer (the travel gap, nothing on screen) and a section
// holding a sticky panel, so the browser does the motion natively (panels slide up, pin, slide away) and Lenis
// smooths it.
// Appearing and disappearing are not scrubbed by the scroll: each chapter has a window of scroll in which it is
// shown, and crossing into or out of it sets data-shown, which plays a timed transition (the card's lines build
// in one after another; leaving is a quick fade). The window has hysteresis, so rocking the wheel at its edge
// can't leave type half-faded or flickering, and a transition reverses cleanly from wherever it is.
// State is written in the same step that moves the page (Lenis's scroll callback, and the native scroll event
// for touch and reduced motion), never on a separate frame loop that could run a frame behind.
// Free-standing type (no card behind it) takes its tone from the print beneath it: a sampler reads the canvas a
// few times a second and flips any [data-tone] element between ink and paper.
// The cards' content lives in cards.tsx, shared with Explore mode's checkpoint cards.
import Lenis from 'lenis';
import { useEffect, useRef, useState } from 'react';
import { CHAPTERS, PERSON } from './chapters';
import { layout } from './progress';
import { AboutCard, Clock, ProjectsCard, SummitCards, ToolsCard, TravelCard, VideosCard } from './cards';
import { commands } from '@/game/store';
import PixelKnot from './PixelKnot';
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
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
            {s === 'summer' ? <>
              <circle cx="12" cy="12" r="4.5" />
              <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
            </> : [0,60,120,180,240,300].map(angle =>
              <path key={angle} transform={`rotate(${angle} 12 12)`} d="M12 12V1.5M9 4l3 3 3-3" />
            )}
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
    const shown = secs.map(() => false);
    const update = () => {
      const y = (Math.max(0, scrollY) / scrollUnit()) * 100;
      let active = 0;
      secs.forEach((s, i) => {
        const c = CHAPTERS[i], s0 = starts[i];
        // shown from when the panel is two thirds of the way up to its place until just after it starts to leave
        // (or earlier, for place names that clear out of the way of the view: `hide`, a fraction of the read)
        const a = i === 0 ? -Infinity : s0 - 34;
        const b = s0 + c.read * (c.hide ?? 1) + 14;
        const h = 7; // hysteresis, in viewport-height percent
        const on = shown[i] ? y > a - h && y < b + h : y >= a && y <= b;
        const inactive = !on || !!document.documentElement.dataset.jmode || document.documentElement.hasAttribute('data-jcatchup');
        if (s.inert !== inactive) s.inert = inactive;
        if (on !== shown[i]) {
          shown[i] = on;
          s.dataset.shown = on ? '1' : '0';
        }
        if (y >= s0 - 60) active = i;
      });
      // the scene softens behind a card while you read it (not behind place names: there the view is the point)
      const r = CHAPTERS.some((c, i) => shown[i] && c.card);
      if (r !== reading) { reading = r; if (r) document.documentElement.dataset.jread = '1'; else delete document.documentElement.dataset.jread; }
      if (active !== lastActive) {
        lastActive = active;
        const c = CHAPTERS[active];
        if (hudNo.current) hudNo.current.textContent = c.n ?? '';
        if (hudLabel.current) hudLabel.current.textContent = active ? c.label : '';
      }
      if (rail.current) rail.current.style.transform = `scaleY(${clamp01(y / max).toFixed(4)})`;
    };
    history.scrollRestoration = 'manual';
    scrollTo(0, 0);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Lenis smooths wheel and trackpad input; touch keeps native momentum
    const lenis = reduce ? null : new Lenis({ autoRaf: true, allowNestedScroll: true, lerp: 0.16, wheelMultiplier: 0.85 });
    lenis?.on('scroll', update);
    const cue = continueButton.current;
    const advance = () => {
      const y = (starts[1] + 4) * scrollUnit() / 100;
      const focus = () => secs[1].focus({ preventScroll: true });
      if (lenis) lenis.scrollTo(y, { duration: 2.65, easing: t => t*t*(3-2*t), onComplete: focus });
      else {
        scrollTo(0, y);
        update();
        focus();
      }
    };
    cue?.addEventListener('click', advance);
    const onResize = () => {
      const progress = scrollY / scrollUnit();
      setUnit();
      if (!document.documentElement.dataset.jmode && matchMedia('(pointer: fine)').matches) {
        lenis?.resize();
        if (lenis) lenis.scrollTo(progress * scrollUnit(), { immediate: true });
        else scrollTo(0, progress * scrollUnit());
      }
      update();
    };
    // Explore mode holds the page still; leaving it puts the scroll back where the journey resumes
    const onMode = (e: Event) => {
      const m = (e as CustomEvent<string>).detail;
      if (m === 'explore') lenis?.stop();
      else {
        lenis?.start();
        requestAnimationFrame(() => el.querySelector<HTMLElement>('[data-chapter][data-shown="1"]:not([inert])')?.focus({ preventScroll: true }));
      }
      update();
    };
    const onScrollTo = (e: Event) => {
      const px = (e as CustomEvent<number>).detail;
      if (lenis) { lenis.scrollTo(px, { immediate: true, force: true }); } else scrollTo(0, px);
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
      lenis?.destroy();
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
      if (performance.now() - settledAt > 2500 || document.documentElement.hasAttribute('data-jcatchup')) return;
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
              <PixelKnot />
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
          <p className={styles.role}><span className={styles.chip}>A family destination for generations. The trail runs straight down the main street.</span></p>
        </div>
      ))}

      {chapter(4, 'cWork', <ProjectsCard />)}

      {chapter(5, 'cWork', <VideosCard />)}

      {chapter(6, 'cWork', <ToolsCard />)}

      {chapter(7, 'cHut', (
        <div className={styles.place}>
          <p className={styles.meta}><span className={styles.chip}>07</span><span className={styles.chip}>Hörnlihütte · 3 260 m</span></p>
          <h2 className={styles.display} data-tone="light">Hörnli Hut</h2>
          <p className={styles.role}><span className={styles.chip}>From the hut, the route follows the ridge to the summit.</span></p>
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
          {desktop && <button className={`${styles.sign} ${styles.play}`} data-nodrag type="button" onClick={() => commands.send({ type: 'enter', fly: true })}>
            <span>Play the game<small>{season === 'winter' ? 'Fly the Hörnli ridge · Ski to Zermatt' : 'Paraglide from the summit'}</small></span>
            <span className={styles.arrow} aria-hidden>↗</span>
          </button>}
          <SummitCards />
        </div>
      ))}
    </div>
  );
}
