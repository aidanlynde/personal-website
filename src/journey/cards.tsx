'use client';
// Shared with Explore, which supplies its own entrance animation via CardBuild.
import dynamic from 'next/dynamic';
import PixelMorph, { PixelGlyph, type LifeIcon } from '@/app/components/landing/PixelMorph';
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { PERSON, PROJECTS, RESEARCH_PROJECTS } from './chapters';
import NewsletterForm from '@/app/components/landing/NewsletterForm';
import { CALENDLY_URL, PACKAGES, PROCESS, FAQS } from '@/app/routes/consulting/offers';
import Image from 'next/image';
import PalletoCover from '@/app/components/PalletoCover';
import styles from './overlay.module.css';

const TravelMap = dynamic(() => import('./TravelMap'), {
  ssr: false,
  loading: () => <div className={styles.mapLoading} />,
});

export const CardBuild = createContext<string>('');

export function Num({ n, label }: { n?: string; label: string }) {
  return (
    <p className={styles.kicker}>
      {n && <span className={styles.no}>{n}</span>}
      <span className={styles.dash} aria-hidden />
      <span>{label}</span>
    </p>
  );
}

export const ext = (href: string) =>
  href.startsWith('http') || href.endsWith('.pdf') ? { target: '_blank', rel: 'noopener noreferrer' } : {};

/** A child of a card that fades and lifts in at its own point in the build. */
export const B = ({
  i,
  className,
  children,
  as: Tag = 'div',
}: {
  i: number;
  className?: string;
  children: React.ReactNode;
  as?: 'div' | 'p' | 'ul' | 'h2' | 'h3';
}) => {
  const build = useContext(CardBuild);
  return (
    <Tag className={`${build} ${className ?? ''}`} style={{ '--i': i } as CSSProperties}>
      {children}
    </Tag>
  );
};

/** Local time somewhere, ticking: a small sign the page is live while you read. */
export function Clock({ tz }: { tz: string }) {
  const [t, setT] = useState('');
  useEffect(() => {
    const f = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: tz,
    });
    const tick = () => setT(f.format(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [tz]);
  return <span className={styles.clock}>{t || '--:--:--'}</span>;
}

// Static 16×16 silhouettes in the same two inks as the animated glyph.
const linkArt = {
  resume: ['M2 0h8v1h1v1h1v1h1v1h1v12H2z M4 2v12h8V6H8V2z M5 8h6v1H5z M5 11h6v1H5z', 'M5 4h2v2H5z'],
  mail: ['M0 2h16v12H0z M2 4v8h12V4z', 'M2 4h2v1h2v2h4V5h2V4h2v2h-2v1h-2v2H6V7H4V6H2z'],
  linkedin: ['M1 5h3v10H1z M6 5h3v1h1V5h4v1h1v9h-3V8h-2v1H9v6H6z', 'M1 1h3v3H1z'],
  github: [
    'M2 1h2v1h2v1h4V2h2V1h2v4h1v5h-1v1h-2v1h-2v4H6v-2H3v-1H2v-2h1v1h1v1h2v-1H4v-1H2v-1H1V5h1z M4 7v2h2V7z M10 7v2h2V7z',
    '',
  ],
  strava: [
    'M5 0h2v2h1v2h1v2h1v2h1v2H8V8H7V6H5v2H4v2H1V8h1V6h1V4h1V2h1z',
    'M7 10h3v2h2v-2h3v2h-1v2h-1v1h-1v1h-2v-1H9v-1H8v-2H7z',
  ],
};

export function AboutCard() {
  return (
    <article className={`${styles.card} ${styles.about}`}>
      <B i={0}>
        <Num n="01" label="About" />
      </B>
      <div className={styles.aboutHead}>
        <B i={1} className={styles.portrait}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={PERSON.portrait} alt="Aidan Lynde" />
        </B>
        <B i={2} as="h2" className={`${styles.cardTitle} ${styles.aboutName}`}>
          <span>{PERSON.name.join(' ')}</span>
          <PixelMorph tone="alpine" start="mountain" />
        </B>
        <B i={2.5} as="p" className={styles.small}>
          {PERSON.positions.map((position) => (
            <span key={position}>{position}</span>
          ))}
        </B>
      </div>
      <B i={3} as="p" className={styles.lede}>
        {PERSON.bio}
      </B>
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
        {PERSON.links.map(({ label, href, icon }) => (
          <li key={label}>
            <a href={href} {...ext(href)} aria-label={label} title={label}>
              <svg
                viewBox="0 0 16 16"
                fill="currentColor"
                fillRule="evenodd"
                shapeRendering="crispEdges"
                aria-hidden
              >
                <path d={linkArt[icon][0]} />
                {linkArt[icon][1] && <path fill="#4f7089" d={linkArt[icon][1]} />}
              </svg>
            </a>
          </li>
        ))}
      </B>
    </article>
  );
}

function useNearbyCard() {
  const card = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = card.current!;
    if (!el.closest('[data-chapter]') || !window.IntersectionObserver) {
      setNear(true);
      return;
    }
    // Load media on approach, then preserve state when scrolling away.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setNear(true); observer.disconnect(); }
    }, { rootMargin: `${innerHeight * 2}px 0px` });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { card, near };
}

export function TravelCard() {
  const { card, near } = useNearbyCard();
  return (
    <article ref={card} aria-label="Travel" className={`${styles.card} ${styles.travel}`}>
      {near ? <TravelMap /> : <div className={styles.mapLoading} />}
    </article>
  );
}

const Calculator = dynamic(() => import('@/app/routes/consulting/calculator/Calculator'));
const Converter = dynamic(() => import('@/app/routes/tools/heictopng/Converter'));

function Title({ icon, children }: { icon: LifeIcon; children: string }) {
  return (
    <B i={1} as="h2" className={`${styles.cardTitle} ${styles.heading}`}>
      {children}
      <PixelGlyph icon={icon} tone="alpine" />
    </B>
  );
}

type Project = (typeof PROJECTS | typeof RESEARCH_PROJECTS)[number];
const covers = {
  slush: 'slush-logo.png',
  energy: 'heatmap.png',
  econometrics: 'output1.png',
  ml: 'k-means-clust-5.png',
};
function Cover({ id }: { id: Project['id'] }) {
  return (
    <span aria-hidden className={styles.cover} data-art={id}>
      {id === 'palleto' ? (
        <PalletoCover />
      ) : id === 'unrealist' ? (
        <svg viewBox="0 0 180 96" shapeRendering="crispEdges">
          <path fill="#193b3c" d="M17 36l47-13 49 12 49-13v55l-49 13-49-12-47 13z" />
          <path fill="#adc5a7" d="M17 31l47-13 49 12 49-13v55l-49 13-49-12-47 13z" />
          <path fill="#789d89" d="M64 18l49 12v55L64 73z" />
          <path fill="none" stroke="#f6eed7" strokeWidth="5" d="M17 61l47-13 49 12 49-13M38 25v55M138 24v54" />
          <path fill="none" stroke="#729cb2" strokeWidth="8" d="M17 76l24-7 12 3 11-4 49 12 15-4 13-14 21-6" />
          <path fill="#426b5b" d="M21 37h10v10H21zM47 30h12v8H47zM146 29h10v8h-10zM120 63h8v6h-8z" />
          <path fill="#274452" d="M73 6h30v5h7v7h5v23h-5v6h-5v6h-5v6h-5v6h-5v5h-4v-5h-5v-6h-5v-6h-5v-6h-5v-6h-5V18h5v-7h7z" />
          <path fill="#f5eedc" d="M72 29h4v-4h4v-4h4v-4h8v4h4v4h4v4h4v4h-5v12h-8V35h-6v10h-8V33h-5z" />
        </svg>
      ) : id !== 'peanuts' && id !== 'learning' ? (
        <Image fill sizes="400px" alt="" src={`/images/${covers[id]}`} />
      ) : (
        <svg viewBox="0 0 180 96" fill="#eeeade">
          {id === 'peanuts' ? (
            <g shapeRendering="crispEdges">
              {/* Federal courthouse behind the filing and inspection lens. */}
              <path fill="#90aabc" d="M16 39h6v-4h7v-4h7v-4h7v-4h7v-4h8v4h7v4h7v4h7v4h7v4h6v5H16z" />
              <path fill="#365772" d="M32 38h7v-4h7v-4h5v-3h6v3h5v4h7v4h7v2H32z" />
              <path fill="#d5dcd7" d="M19 46h68v4H19zm0 30h68v4H19zm-5 6h78v3H14z" />
              {[24, 38, 52, 66].map((x) => (
                <path key={x} fill="#aabec9" d={`M${x} 52h10v3h-2v16h2v3h-10v-3h2v-16h-2z`} />
              ))}
              <path fill="#182f42" d="M71 21h58v68H71z" />
              <path fill="#809bab" d="M75 16h52v67H75z" />
              <path fill="#eeeade" d="M81 10h39l13 13v55H81z" />
              <path fill="#aabec9" d="M120 10v13h13z" />
              <path stroke="#294b67" strokeWidth="4" d="M88 21h21M88 32h37M88 40h27M88 63h33M88 70h21" />
              <path fill="#9db09a" d="M88 46h38v10H88z" />
              <path stroke="#182f42" strokeWidth="11" d="M138 63l20 20" />
              <path stroke="#9db09a" strokeWidth="6" d="M140 65l17 17" />
              <circle cx="127" cy="51" r="19" fill="#d5dcd7" stroke="#182f42" strokeWidth="6" />
              <circle cx="127" cy="51" r="16" fill="none" stroke="#809bab" strokeWidth="2" />
              <path fill="none" stroke="#294b67" strokeWidth="5" d="M117 50l7 7 13-14" />
              <path fill="#d5dcd7" d="M150 17h3v5h5v3h-5v5h-3v-5h-5v-3h5zM25 12h2v3h3v2h-3v3h-2v-3h-3v-2h3z" />
            </g>
          ) : (
            [30, 70, 110, 150].map((x) => (
              <g key={x}>
                <path stroke="#9db09a" strokeWidth="2" d={`M90 24L${x} 71`} />
                <circle cx={x} cy="71" r="8" />
                <circle cx="90" cy="24" r="14" />
                <circle cx="90" cy="24" r="6" fill="#526d87" />
              </g>
            ))
          )}
        </svg>
      )}
    </span>
  );
}

function ProjectRole({ project }: { project: Project }) {
  if (!('role' in project)) return null;
  return project.role === 'Consultant' ? (
    <a className={styles.projectRole} href={CALENDLY_URL} {...ext(CALENDLY_URL)} title="Book a free consultation">
      {project.role} ↗
    </a>
  ) : (
    <span className={styles.projectRole}>{project.role}</span>
  );
}

export function ProjectsCard() {
  const [services, showServices] = useState(false);
  const [research, setResearch] = useState(false);
  const projects = research ? RESEARCH_PROJECTS : PROJECTS;
  const [item, select] = useState<Project | null>(null);
  if (services && item) {
    return (
      <div className={`${styles.summitCards} ${styles.projectServices}`}>
        <Services backLabel={item.title} onBack={() => showServices(false)} />
      </div>
    );
  }
  return (
    <article
      className={`${styles.card} ${styles.gallery}`}
      onKeyDown={(e) => {
        if ((item || research) && e.key === 'Escape') {
          e.preventDefault();
          if (item) select(null);
          else setResearch(false);
        }
      }}
    >
      {item ? (
        <div className={styles.detail}>
          <button className={styles.action} autoFocus onClick={() => select(null)}>
            ← {research ? 'Research projects' : 'Projects'}
          </button>
          <Cover id={item.id} />
          <Title icon={research ? 'book' : 'laptop'}>{item.title}</Title>
          <ProjectRole project={item} />
          <small>
            {item.status}
            {'year' in item && ` · ${item.year}`}
            {'stack' in item && ` · ${item.stack}`}
          </small>
          <p>
            <strong>{item.summary}</strong> {item.story}
          </p>
          {'services' in item && (
            <div className={styles.servicesUsed}>
              <small>Services used</small>
              <div>{item.services.join(' · ')}</div>
              <button className={styles.action} onClick={() => showServices(true)}>
                View consulting services →
              </button>
            </div>
          )}
          {'disclosure' in item && <p className={styles.disclosure}>{item.disclosure}</p>}
          {item.links.map(([label, url]) => (
            <a key={url} href={url} {...ext(url)}>
              {label} ↗
            </a>
          ))}
        </div>
      ) : (
        <>
          <B i={0} className={styles.projectNav}>
            <Num n="04" label="Projects" />
            <button type="button" onClick={() => setResearch(!research)}>
              {research ? '← Notable projects' : 'Research projects →'}
            </button>
          </B>
          <Title icon={research ? 'book' : 'laptop'}>{research ? 'Research projects' : 'Notable projects'}</Title>
          <B i={2} className={styles.tiles}>
            {projects.map((p) => (
              <div key={p.id} className={styles.tile}>
                <Cover id={p.id} />
                <button onClick={() => select(p)}>
                  <strong>{p.title}&nbsp;↗</strong>
                </button>
                <ProjectRole project={p} />
                <span className={styles.projectSummary}>{p.summary}</span>
                <small data-status={p.status}>{p.status}{'year' in p && ` · ${p.year}`}</small>
              </div>
            ))}
          </B>
        </>
      )}
    </article>
  );
}

function PreviewClip({ file, label, near }: { file: string; label: string; near: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const paused = useRef(false);

  useEffect(() => {
    const video = ref.current!;
    const chapter = video.closest('[data-chapter]');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    const sync = () => {
      if (!visible || chapter?.hasAttribute('inert') || document.hidden) video.pause();
      else if (!paused.current && !reduced.matches) video.play().catch(() => {});
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.5;
        sync();
      },
      { threshold: 0.5 },
    );
    observer.observe(video);
    const mode = new MutationObserver(sync);
    if (chapter) mode.observe(chapter, { attributeFilter: ['inert'] });
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      mode.disconnect();
      document.removeEventListener('visibilitychange', sync);
      video.pause();
    };
  }, []);

  return (
    <button
      className={styles.preview}
      type="button"
      aria-label={`${playing ? 'Pause' : 'Play'} ${label}`}
      onClick={() => {
        const video = ref.current!;
        paused.current = !video.paused;
        if (video.paused) video.play().catch(() => {});
        else video.pause();
      }}
    >
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
        poster={near ? `/videos/${file}-poster.jpg` : undefined}
        src={`/videos/${file}.mp4`}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <span>
        {label}
        <span aria-hidden>{playing ? 'Ⅱ' : '▶'}</span>
      </span>
    </button>
  );
}

export function VideosCard() {
  const { card, near } = useNearbyCard();
  return (
    <article ref={card} className={`${styles.card} ${styles.videos}`}>
      <B i={0}>
        <Num n="05" label="Videos" />
      </B>
      <Title icon="camera">My YouTube channel</Title>
      <B i={2} as="p" className={styles.lede}>
        I’d rather make a video than write a post. I’m using YouTube to keep an honest record of what I’m
        building, what I’m learning and where I’ve been.
      </B>
      <B i={3} className={styles.clips}>
        <PreviewClip near={near} file="work" label="The office" />
        <PreviewClip near={near} file="wander" label="After hours" />
      </B>
      <B i={4} className={styles.release}>
        <svg aria-hidden="true" viewBox="0 0 24 16" width="24" fill="currentColor">
          <path fillRule="evenodd" d="M2 0h20v2h2v12h-2v2H2v-2H0V2h2zM9 4v8l7-4z" />
        </svg>
        First video coming soon
      </B>
    </article>
  );
}

export function ToolsCard() {
  const [view, set] = useState('intro');
  return (
    <article className={`${styles.card} ${styles.list} ${styles.tools}`}>
      {view === 'intro' ? (
        <>
          <B i={0}>
            <Num n="06" label="Tools" />
          </B>
          <Title icon="palette">Borrow my tools</Title>
          <B i={2} as="p" className={styles.lede}>
            Sometimes I’d rather spend a weekend building a tool than pay for another subscription.
            Here are a few I use every day.
          </B>
          <B i={3}>
            <button className={styles.converterPromo} onClick={() => set('converter')}>
              <span className={styles.filePair} aria-hidden="true">
                {['HEIC', 'PNG'].map((format) => (
                  <span key={format}>
                    <PixelGlyph icon="mountain" tone="alpine" />
                    {format}
                  </span>
                ))}
              </span>
              <span>
                <small>Free tool</small>
                <strong>HEIC to PNG →</strong>
                Convert photos right in your browser.
              </span>
            </button>
          </B>
          <button className={styles.action} onClick={() => set('shelf')}>
            Open the toolbox →
          </button>
        </>
      ) : (
        <>
          <button autoFocus className={styles.action} onClick={() => set(view === 'shelf' ? 'intro' : 'shelf')}>
            ← {view === 'shelf' ? 'Back to tools' : 'Toolbox'}
          </button>
          {view === 'converter' ? (
            <Converter />
          ) : (
            <>
              <Title icon="palette">Toolbox</Title>
              <button onClick={() => set('converter')}>
                HEIC to PNG <small>Free · Convert locally →</small>
              </button>
              <a href="/training" target="_blank" rel="noreferrer">
                My Gym Tracker <small>Sign in ↗</small>
              </a>
              <a href="/routes/crm" target="_blank" rel="noreferrer">
                Lynde CRM <small>Sign in ↗</small>
              </a>
              <p className={styles.toolsSoon}>More free developer tools coming very soon</p>
            </>
          )}
        </>
      )}
    </article>
  );
}

function Services({ backLabel, onBack }: { backLabel: string; onBack: () => void }) {
  const [view, set] = useState('pricing');
  return (
    <article key={view} className={`${styles.card} ${styles.offers}`}>
      <button autoFocus className={styles.action} onClick={() => (view === 'pricing' ? onBack() : set('pricing'))}>
        ← {view === 'pricing' ? backLabel : 'Services'}
      </button>
      {view === 'pricing' ? (
        <>
          <Title icon="laptop">Lynde Engineering</Title>
          <p>
            We start with a free 30-minute call. We’ll pick a scope and a price together. You’ll see what’s working
            each week and get 30 days of support after launch.
          </p>
          <div className={styles.ctaRow}>
            <button className={styles.cta} onClick={() => set('calculator')}>
              Estimate your project →
            </button>
            <a className={styles.more} href={CALENDLY_URL} {...ext(CALENDLY_URL)}>
              Book a call ↗
            </a>
          </div>
          {PACKAGES.map((p) => (
            <details key={p.name}>
              <summary>
                {p.name} <strong>{p.price}</strong>
              </summary>
              <p>{p.meta.join(' · ')}</p>
              <p>{p.desc}</p>
              <ul>
                {p.incl.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </details>
          ))}
          <details>
            <summary>How we’ll work together</summary>
            {PROCESS.map((p) => (
              <p key={p.n}>
                <strong>
                  {p.when} · {p.title}
                </strong>
                <br />
                {p.desc}
              </p>
            ))}
          </details>
          <details>
            <summary>Common questions</summary>
            {FAQS.map((f) => (
              <p key={f.q}>
                <strong>{f.q}</strong>
                <br />
                {f.a}
              </p>
            ))}
          </details>
        </>
      ) : (
        <Calculator embedded />
      )}
    </article>
  );
}

export function SummitCards({ consulting, onConsultingChange }: {
  consulting?: boolean;
  onConsultingChange?: (open: boolean) => void;
} = {}) {
  const [local, setLocal] = useState(false);
  const set = onConsultingChange ?? setLocal;
  return (
    <div className={styles.summitCards}>
      {(consulting ?? local) ? (
        <Services backLabel="Summit" onBack={() => set(false)} />
      ) : (
        <>
          <article className={`${styles.card} ${styles.dark}`}>
            <Num label="Work with me · Lynde Engineering" />
            <Title icon="laptop">Let’s ship it</Title>
            <p className={styles.lede}>
              Ready to get your prototype into people’s hands? I’ll audit your code, build what’s missing and
              launch it with you.
            </p>
            <div className={styles.ctaRow}>
              <a className={styles.cta} href={CALENDLY_URL} {...ext(CALENDLY_URL)}>
                Book a free call ↗
              </a>
              <button className={styles.more} onClick={() => set(true)}>
                How I work &amp; pricing →
              </button>
              <a className={styles.more} href={PERSON.links[1].href}>
                Email Aidan ↗
              </a>
            </div>
          </article>
          <article className={`${styles.card} ${styles.news}`}>
            <Num label="Newsletter" />
            <p>Get free tools and resources, project updates and new videos in your inbox.</p>
            <NewsletterForm source="journey" />
            <div className={styles.shop}>
              <strong>Shop · Coming soon</strong>
              <br />
              Physical products I’m designing for life away from the screen.
            </div>
          </article>
        </>
      )}
    </div>
  );
}

/** Each chapter's card content by chapter id (chapters.ts), for the places that show it outside the tour. */
export const CHAPTER_CARDS: Record<string, () => React.ReactElement> = {
  about: AboutCard,
  travel: TravelCard,
  projects: ProjectsCard,
  videos: VideosCard,
  tools: ToolsCard,
  summit: SummitCards,
};
