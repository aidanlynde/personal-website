'use client';
// The content of the journey's cards, shared by the scroll tour (Overlay.tsx) and Explore mode (the game's
// checkpoint cards, src/game/ui). Both render the same components with the same styles; the only difference is how
// the lines arrive: the tour builds them in when the chapter is shown (overlay.module.css .build), the game passes
// its own class through CardBuild (they build in when the card opens).
import dynamic from 'next/dynamic';
import PixelMorph, { PixelGlyph, type LifeIcon } from '@/app/components/landing/PixelMorph';
import { createContext, useContext, useEffect, useState, type CSSProperties } from 'react';
import { PERSON, PROJECTS, RESEARCH_PROJECTS } from './chapters';
import NewsletterForm from '@/app/components/landing/NewsletterForm';
import { CALENDLY_URL, PACKAGES, PROCESS, FAQS } from '@/app/routes/consulting/offers';
import Image from 'next/image';
import styles from './overlay.module.css';

const TravelMap = dynamic(() => import('./TravelMap'), {
  ssr: false,
  loading: () => <div className={styles.mapLoading} />,
});

/** The class each line of a card builds in with (the tour's by default). */
export const CardBuild = createContext<string>(styles.build);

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

export function TravelCard() {
  return (
    <article aria-label="Travel" className={`${styles.card} ${styles.travel}`}>
      <TravelMap />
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
  palleto: 'palleto-koi.png',
  slush: 'slush-logo.png',
  energy: 'heatmap.png',
  econometrics: 'output1.png',
  ml: 'k-means-clust-5.png',
};
function Cover({ id }: { id: Project['id'] }) {
  return (
    <span aria-hidden className={styles.cover} data-art={id}>
      {id === 'auth' ? (
        <code>
          <span>POST</span> /auth/login
        </code>
      ) : id !== 'peanuts' && id !== 'learning' ? (
        <Image fill sizes="400px" alt="" src={`/images/${covers[id]}`} />
      ) : (
        <svg viewBox="0 0 180 96" fill="#eeeade">
          {id === 'peanuts' ? (
            <>
              <path fill="#9db09a" d="M50 16h68v72H50z" />
              <path d="M60 8h68v72H60z" />
              <path stroke="#2a4c6e" strokeWidth="4" d="M70 21h24M70 32h47M70 41h39M70 50h45" />
              <path fill="#3e6352" d="M75 57h75v16H75z" />
              <text x="80" y="68" fontSize="9" fontFamily="monospace">
                CLASS ACTION
              </text>
            </>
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

export function ProjectsCard() {
  const [research, setResearch] = useState(false);
  const projects = research ? RESEARCH_PROJECTS : PROJECTS;
  const [item, select] = useState<Project | null>(null);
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
          <small>
            {item.status} · {item.stack}
          </small>
          <p>
            <strong>{item.summary}</strong> {item.story}
          </p>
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
              {research ? '← Featured projects' : 'Research projects →'}
            </button>
          </B>
          <Title icon={research ? 'book' : 'laptop'}>{research ? 'Research projects' : 'Things I’ve built'}</Title>
          <B i={2} className={styles.tiles}>
            {projects.map((p) => (
              <button key={p.id} onClick={() => select(p)}>
                <Cover id={p.id} />
                <strong>{p.title}&nbsp;↗</strong>
                <span className={styles.projectSummary}>{p.summary}</span>
                <small>{p.status}</small>
              </button>
            ))}
          </B>
        </>
      )}
    </article>
  );
}

export function VideosCard() {
  return (
    <article className={`${styles.card} ${styles.list}`}>
      <B i={0}>
        <Num n="05" label="Videos" />
      </B>
      <Title icon="camera">My YouTube channel</Title>
      <B i={2} as="p" className={styles.lede}>
        YouTube is my favorite place to share what I’m up to and meet people who are into it too. I’m filming my
        life as it happens so I can look back at the ideas I’ve chased, what I’ve learned and the places I’ve been.
      </B>
      <B i={3}>
        <span className={styles.tag}>Coming soon</span>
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
            Sometimes I’d rather spend a weekend building a tool than pay for another subscription. Here’s what I
            use day to day. Start with the free photo converter. More apps, prompts, guides and paid tools are on
            the way.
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
              <a href="https://ppfl-demo.vercel.app/" target="_blank" rel="noreferrer">
                Federated learning <small>Interactive demo ↗</small>
              </a>
              <a href="/training" target="_blank" rel="noreferrer">
                Training <small>Sign in ↗</small>
              </a>
              <a href="/routes/crm" target="_blank" rel="noreferrer">
                Lynde CRM <small>Sign in ↗</small>
              </a>
            </>
          )}
        </>
      )}
    </article>
  );
}

export function SummitCards() {
  const [view, set] = useState('summit');
  return (
    <div className={styles.summitCards}>
      {view !== 'summit' ? (
        <article key={view} data-lenis-prevent className={`${styles.card} ${styles.offers}`}>
          <button
            autoFocus
            className={styles.action}
            onClick={() => set(view === 'pricing' ? 'summit' : 'pricing')}
          >
            ← {view === 'pricing' ? 'Summit' : 'Services'}
          </button>
          {view === 'pricing' ? (
            <>
              <Title icon="laptop">Lynde Engineering</Title>
              <p>
                We start with a free 30-minute call. We’ll pick a scope and a price together. You’ll see what’s
                working each week and get 30 days of support after launch.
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
              <button className={styles.more} onClick={() => set('pricing')}>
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
