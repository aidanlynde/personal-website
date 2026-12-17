'use client';
// The content of the journey's cards, shared by the scroll tour (Overlay.tsx) and Explore mode (the game's
// checkpoint cards, src/game/ui). Both render the same components with the same styles; the only difference is how
// the lines arrive: the tour builds them in when the chapter is shown (overlay.module.css .build), the game passes
// its own class through CardBuild (they build in when the card opens).
import dynamic from 'next/dynamic';
import { createContext, useContext, useEffect, useId, useState, type CSSProperties, type FormEvent } from 'react';
import { CONSULTING, PERSON, PROJECTS } from './chapters';
import { DESTINATIONS } from '@/data/destinations';
import styles from './overlay.module.css';

const TravelMap = dynamic(() => import('./TravelMap'), { ssr: false, loading: () => <div className={styles.mapLoading} /> });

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

export const ext = (href: string) => (href.startsWith('http') || href.endsWith('.pdf') ? { target: '_blank', rel: 'noopener noreferrer' } : {});

/** A child of a card that fades and lifts in at its own point in the build. */
export const B = ({ i, className, children, as: Tag = 'div' }: { i: number; className?: string; children: React.ReactNode; as?: 'div' | 'p' | 'ul' | 'h2' | 'h3' }) => {
  const build = useContext(CardBuild);
  return <Tag className={`${build} ${className ?? ''}`} style={{ '--i': i } as CSSProperties}>{children}</Tag>;
};

/** Local time somewhere, ticking: a small sign the page is live while you read. */
export function Clock({ tz }: { tz: string }) {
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
  // the form can be on the page twice (the tour's summit and the game's card), so its field id is unique per copy
  const id = useId();
  // TODO: connect an email provider. Until then the form explains rather than pretending to subscribe.
  const submit = (e: FormEvent) => { e.preventDefault(); setState('noted'); };
  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.metaLabel} htmlFor={id}>Email</label>
      <div className={styles.field}>
        <input id={id} type="email" required placeholder="you@domain.com" autoComplete="email" />
        <button type="submit">Join</button>
      </div>
      <p className={styles.formNote} aria-live="polite">
        {state === 'noted' ? 'The list opens soon. Thanks for the interest.' : 'One letter a month: builds, routes and films.'}
      </p>
    </form>
  );
}

export function AboutCard() {
  return (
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
  );
}

export function TravelCard() {
  const countries = new Set(DESTINATIONS.map((d) => d.name.split(', ').pop())).size;
  return (
    <article className={`${styles.card} ${styles.travel}`}>
      <div className={styles.travelHead}>
        <B i={0}><Num n="02" label="What I do for fun" /></B>
        <B i={1} as="h2" className={styles.cardTitle}>Travel</B>
        <B i={1.5} as="p" className={styles.small}>{DESTINATIONS.length} places · {countries} countries and states. Tap a pin.</B>
      </div>
      <B i={2} className={styles.mapWrap}><TravelMap /></B>
    </article>
  );
}

export function ProjectsCard() {
  return (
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
  );
}

export function VideosCard() {
  return (
    <article className={`${styles.card} ${styles.list}`}>
      <B i={0}><Num n="05" label="Videos" /></B>
      <B i={1} as="h2" className={styles.cardTitle}>Documentary-style essays</B>
      <B i={2} as="p" className={styles.lede}>Films about building things and the places in between. First one is in production.</B>
      <B i={3}><span className={styles.tag}>YouTube · coming soon</span></B>
    </article>
  );
}

export function ToolsCard() {
  return (
    <article className={`${styles.card} ${styles.list}`}>
      <B i={0}><Num n="06" label="Tools" /></B>
      <B i={1} as="h2" className={styles.cardTitle}>Tools I&rsquo;ve shipped</B>
      <B i={2} as="p" className={styles.lede}>Apps and utilities, built for my own work first and then made public.</B>
      <B i={3}><a className={styles.more} href="/routes/tools">Browse tools →</a></B>
    </article>
  );
}

/** The summit's two cards: the newsletter and Lynde Engineering. */
export function SummitCards() {
  return (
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
