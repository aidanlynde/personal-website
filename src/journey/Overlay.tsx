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
import dynamic from 'next/dynamic';
import Lenis from 'lenis';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { CHAPTERS, CONSULTING, PERSON, PROJECTS } from './chapters';
import { layout } from './progress';
import { DESTINATIONS } from '@/data/destinations';
import styles from './overlay.module.css';

const TravelMap = dynamic(() => import('./TravelMap'), { ssr: false, loading: () => <div className={styles.mapLoading} /> });

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** One viewport height in px, stable across mobile URL-bar show/hide (which would otherwise jolt the layout). */
let unitPx = 0;
export const scrollUnit = () => unitPx || (typeof window === 'undefined' ? 800 : innerHeight);

export type Season = 'summer' | 'winter';
export const SEASON_EVENT = 'journey:season';
export function initialSeason(): Season {
  if (typeof window === 'undefined') return 'summer';
  const q = new URLSearchParams(location.search).get('season');
  if (q === 'winter' || q === 'summer') return q;
  try { return localStorage.getItem('journey-season') === 'winter' ? 'winter' : 'summer'; } catch { return 'summer'; }
}

const { starts, gaps, max } = layout(CHAPTERS);

function Num({ n, label }: { n?: string; label: string }) {
  return (
    <p className={styles.kicker}>
      {n && <span className={styles.no}>{n}</span>}
      <span className={styles.dash} aria-hidden />
      <span>{label}</span>
    </p>
  );
}

const ext = (href: string) => (href.startsWith('http') || href.endsWith('.pdf') ? { target: '_blank', rel: 'noopener noreferrer' } : {});

/** A child of a card that fades and lifts in at its own point in the build. */
const B = ({ i, className, children, as: Tag = 'div' }: { i: number; className?: string; children: React.ReactNode; as?: 'div' | 'p' | 'ul' | 'h2' | 'h3' }) => (
  <Tag className={`${styles.build} ${className ?? ''}`} style={{ '--i': i } as CSSProperties}>{children}</Tag>
);

/** Local time somewhere, ticking: a small sign the page is live while you read. */
function Clock({ tz }: { tz: string }) {
  const [t, setT] = useState('');
  useEffect(() => {
    const f = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: tz });
    const tick = () => setT(f.format(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [tz]);
  return <span className={styles.clock}>{t || '--:--:--'}</span>;
}

function Newsletter() {
  const [state, setState] = useState<'idle' | 'noted'>('idle');
  // TODO: connect an email provider. Until then the form explains rather than pretending to subscribe.
  const submit = (e: FormEvent) => { e.preventDefault(); setState('noted'); };
  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.metaLabel} htmlFor="jn-email">Email</label>
      <div className={styles.field}>
        <input id="jn-email" type="email" required placeholder="you@domain.com" autoComplete="email" />
        <button type="submit">Join</button>
      </div>
      <p className={styles.formNote} aria-live="polite">
        {state === 'noted' ? 'The list opens soon. Thanks for the interest.' : 'One letter a month: builds, routes and films.'}
      </p>
    </form>
  );
}

function SeasonToggle() {
  const [season, setSeason] = useState<Season>('summer');
  useEffect(() => { setSeason(initialSeason()); }, []);
  const pick = (s: Season) => {
    setSeason(s);
    try { localStorage.setItem('journey-season', s); } catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent(SEASON_EVENT, { detail: s }));
  };
  return (
    <div className={styles.season} role="radiogroup" aria-label="Season">
      {(['summer', 'winter'] as Season[]).map((s) => (
        <button key={s} type="button" role="radio" aria-checked={season === s} className={season === s ? styles.seasonOn : ''} onClick={() => pick(s)}>
          {s}
        </button>
      ))}
    </div>
  );
}

export default function Overlay() {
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
        if (hudLabel.current) hudLabel.current.textContent = c.label;
      }
      if (rail.current) rail.current.style.transform = `scaleY(${clamp01(y / max).toFixed(4)})`;
    };
    history.scrollRestoration = 'manual';
    scrollTo(0, 0);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Lenis smooths wheel and trackpad input; touch keeps native momentum
    const lenis = reduce ? null : new Lenis({ autoRaf: true, lerp: 0.07, wheelMultiplier: 0.85 });
    lenis?.on('scroll', update);
    const onResize = () => { setUnit(); update(); };
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', onResize);
    update();
    return () => {
      delete document.documentElement.dataset.jread;
      lenis?.destroy();
      removeEventListener('scroll', update);
      removeEventListener('resize', onResize);
    };
  }, []);

  // tone sampler: read the print under each free-standing piece of type and pick ink or paper for it
  useEffect(() => {
    const W = 64, H = 40;
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const ctx = off.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const id = setInterval(() => {
      const gl = document.querySelector<HTMLCanvasElement>('main[data-journey] canvas');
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
    return () => clearInterval(id);
  }, []);

  const chapter = (i: number, cls: string, children: React.ReactNode) => {
    const c = CHAPTERS[i];
    return [
      gaps[i] > 0 && <div key={`${c.id}-gap`} aria-hidden style={{ height: `calc(var(--jvh, 1svh) * ${gaps[i]})` }} />,
      <section
        key={c.id}
        data-chapter={c.id}
        aria-label={c.label}
        className={`${styles.chapter} ${styles[cls] ?? ''}`}
        style={{ height: `calc(var(--jvh, 1svh) * ${c.read + 100})` }}
      >
        <div className={styles.pin}>{children}</div>
      </section>,
    ];
  };

  const countries = new Set(DESTINATIONS.map((d) => d.name.split(', ').pop())).size;

  return (
    <div ref={root} className={styles.overlay}>
      <div className={styles.hud}>
        <SeasonToggle />
        <span className={styles.hudLabel} data-tone="light" aria-hidden>
          <span ref={hudNo} className={styles.no} />
          <span ref={hudLabel}>Stellisee</span>
        </span>
      </div>
      <div className={styles.rail} data-tone="light" aria-hidden>
        <span ref={rail} className={styles.railFill} />
        {starts.slice(1).map((s, i) => <i key={i} style={{ top: `${(s / max) * 100}%` }} />)}
      </div>

      {chapter(0, 'cTitle', (
        <header className={styles.title}>
          <p className={styles.meta}><span className={styles.chip}>46.015° N · 7.801° E</span><span className={styles.chip}>Stellisee, Zermatt · 2 538 m</span></p>
          <h1 className={styles.display} data-tone="light"><span>{PERSON.name[0]}</span><span>{PERSON.name[1]}</span></h1>
          <p className={styles.role}><span className={styles.chip}>{PERSON.role}</span></p>
        </header>
      ))}

      {chapter(1, 'cAbout', (
        <article className={`${styles.card} ${styles.about}`}>
          <B i={0}><Num n="01" label="About" /></B>
          <div className={styles.aboutHead}>
            <B i={1} className={styles.portrait}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={PERSON.portrait} alt="Aidan Lynde" />
            </B>
            <div>
              <B i={2} as="h2" className={styles.cardTitle}>{PERSON.name.join(' ')}</B>
              <B i={2.5} as="p" className={styles.small}>{PERSON.role}</B>
            </div>
          </div>
          <B i={3} as="p" className={styles.lede}>{PERSON.bio}</B>
          <B i={4} className={styles.facts}>
            {PERSON.facts.map(([k, v]) => (
              <div key={k}>
                <span className={styles.metaLabel}>{k}</span>
                <span>{v}</span>
                {k === 'Based' && <Clock tz="America/Chicago" />}
              </div>
            ))}
          </B>
          <B i={5} as="ul" className={styles.links}>
            {PERSON.links.map((l) => <li key={l.label}><a href={l.href} {...ext(l.href)}>{l.label}<span aria-hidden> ↗</span></a></li>)}
          </B>
        </article>
      ))}

      {chapter(2, 'cTravel', (
        <article className={`${styles.card} ${styles.travel}`}>
          <div className={styles.travelHead}>
            <B i={0}><Num n="02" label="What I do for fun" /></B>
            <B i={1} as="h2" className={styles.cardTitle}>Travel</B>
            <B i={1.5} as="p" className={styles.small}>{DESTINATIONS.length} places · {countries} countries and states. Tap a pin.</B>
          </div>
          <B i={2} className={styles.mapWrap}><TravelMap /></B>
        </article>
      ))}

      {chapter(3, 'cZermatt', (
        <div className={styles.place}>
          <p className={styles.meta}><span className={styles.chip}>03</span><span className={styles.chip}>Valais · 1 608 m · <Clock tz="Europe/Zurich" /></span></p>
          <h2 className={styles.display} data-tone="light">Zermatt</h2>
          <p className={styles.role}><span className={styles.chip}>A family destination for generations. The trail runs straight down the main street.</span></p>
        </div>
      ))}

      {chapter(4, 'cWork', (
        <article className={`${styles.card} ${styles.list}`}>
          <B i={0}><Num n="04" label="Projects" /></B>
          <B i={1} as="h2" className={styles.cardTitle}>Things I&rsquo;ve built</B>
          <B i={2} as="ul" className={styles.rows}>
            {PROJECTS.map((p, j) => (
              <li key={p.title}>
                <a href={p.href}>
                  <span className={styles.rowNo}>{String(j + 1).padStart(2, '0')}</span>
                  <span className={styles.rowTitle}>{p.title}</span>
                  <span className={styles.rowMeta}>{p.meta}</span>
                  <span aria-hidden className={styles.arrow}>→</span>
                </a>
              </li>
            ))}
          </B>
          <B i={3}><a className={styles.more} href="/routes/projects">All projects →</a></B>
        </article>
      ))}

      {chapter(5, 'cWork', (
        <article className={`${styles.card} ${styles.list}`}>
          <B i={0}><Num n="05" label="Videos" /></B>
          <B i={1} as="h2" className={styles.cardTitle}>Documentary-style essays</B>
          <B i={2} as="p" className={styles.lede}>Films about building things and the places in between. First one is in production.</B>
          <B i={3}><span className={styles.tag}>YouTube · coming soon</span></B>
        </article>
      ))}

      {chapter(6, 'cWork', (
        <article className={`${styles.card} ${styles.list}`}>
          <B i={0}><Num n="06" label="Tools" /></B>
          <B i={1} as="h2" className={styles.cardTitle}>Tools I&rsquo;ve shipped</B>
          <B i={2} as="p" className={styles.lede}>Apps and utilities, built for my own work first and then made public.</B>
          <B i={3}><a className={styles.more} href="/routes/tools">Browse tools →</a></B>
        </article>
      ))}

      {chapter(7, 'cHut', (
        <div className={styles.place}>
          <p className={styles.meta}><span className={styles.chip}>07</span><span className={styles.chip}>Hörnlihütte · 3 260 m</span></p>
          <h2 className={styles.display} data-tone="light">Hörnli Hut</h2>
          <p className={styles.role}><span className={styles.chip}>Placeholder: this stop&rsquo;s section is still to be decided.</span></p>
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
          <div className={styles.summitCards}>
            <article className={styles.card}>
              <B i={0}><Num label="Newsletter" /></B>
              <B i={1} as="h3" className={styles.cardTitle}>Come along</B>
              <B i={2}><Newsletter /></B>
            </article>
            <article className={`${styles.card} ${styles.dark}`}>
              <B i={0.5}><Num label="Lynde Engineering" /></B>
              <B i={1.5} as="h3" className={styles.cardTitle}>Work with me</B>
              <B i={2.5} as="p" className={styles.lede}>{CONSULTING.pitch}</B>
              <B i={3.5} className={styles.ctaRow}>
                <a className={styles.cta} href={CONSULTING.book} {...ext(CONSULTING.book)}>Book a free call ↗</a>
                <a className={styles.more} href={CONSULTING.more}>How I work →</a>
              </B>
            </article>
          </div>
        </div>
      ))}
    </div>
  );
}
