'use client';
// What each stop says: its big word, anything placed on the picture, and a few lines in the mist below. In the order of
// CHAPTERS. Whatever needs more room opens in the sheet.
import dynamic from 'next/dynamic';
import { useEffect, useRef, type ReactNode } from 'react';
import { CALENDLY_URL } from '@/app/routes/consulting/offers';
import NewsletterForm from '@/app/components/landing/NewsletterForm';
import { DESTINATIONS } from '@/data/destinations';
import { commands } from '@/game/store';
import { AUDITS, LYNDE } from './audits';
import { Cover, ext, LinkIcon, PreviewClip } from './cards';
import { CHAPTERS, PERSON, PROJECTS, type RESEARCH_PROJECTS } from './chapters';
import { FIRST, TOOLS } from '@/tools/list';
import { Names } from '@/tools/Shelf';
import type { SheetView } from './Sheet';
import { routeMarks, type Word } from './words';
import styles from './tour.module.css';

const Globe = dynamic(() => import('./Globe'), { ssr: false });

/** `wide`: the reading goes on past the left half, and the mist with it */
type Stop = { word: Word; scene?: ReactNode; say: ReactNode; wide?: 'pictures' | 'text' };
export type Project = (typeof PROJECTS | typeof RESEARCH_PROJECTS)[number];

export const Out = ({ href, children, className }: { href: string; children: ReactNode; className?: string }) =>
  <a href={href} className={className} {...ext(href)}>{children}</a>;

/** Projects side by side; each picture opens its project. */
export function Prints({ of, open, label }: { of: readonly Project[]; open: (view: SheetView) => void; label: string }) {
  return (
    <ul className={styles.prints} aria-label={label}>
      {of.map((project) => (
        <li key={project.id}>
          <button type="button" onClick={() => open({ name: 'project', project })}>
            <span className={styles.art}><Cover id={project.id} /></span>
            <strong>{project.title}</strong>
            <time>{'year' in project ? project.year : project.status}</time>
            <span>{project.summary}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The three audits, as camps on the way up the Matterhorn. */
const CAMPS = [3, 5, 7];
function Camps() {
  const path = useRef<SVGPathElement>(null), camps = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const draw = (points: [number, number][]) => {
      const el = path.current?.ownerSVGElement;
      if (!el) return;
      const w = el.clientWidth, h = el.clientHeight, at = points.map(([x, y]) => [x * w, y * h]);
      path.current!.setAttribute('d', 'M' + at.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L'));
      CAMPS.forEach((k, i) => { const c = camps.current[i]; if (c) c.style.transform = `translate(${at[k][0].toFixed(1)}px, ${at[k][1].toFixed(1)}px)`; });
    };
    routeMarks.draw = draw;
    return () => { if (routeMarks.draw === draw) routeMarks.draw = null; };
  }, []);
  return (
    <div className={styles.route}>
      <svg aria-hidden="true"><path ref={path} /></svg>
      {CAMPS.map((k, i) => (
        <div key={k} ref={(e) => { camps.current[i] = e; }} className={styles.camp}>
          <p><strong>{AUDITS[i].question}</strong> <span>{AUDITS[i].name}</span></p>
        </div>
      ))}
    </div>
  );
}

export function useStops({ go, open, desktop, near }: {
  go: (index: number) => void; open: (view: SheetView) => void; desktop: boolean; near: number;
}): Stop[] {
  const to = (id: string) => () => go(CHAPTERS.findIndex((c) => c.id === id));
  /** pictures load once their stop is next in line, and stay */
  const reached = useRef(0);
  reached.current = Math.max(reached.current, near + 1);
  const ready = (id: string) => CHAPTERS.findIndex((c) => c.id === id) <= reached.current;

  return [
    {
      word: { lines: ['Aidan Lynde'], tall: ['Aidan', 'Lynde'], fill: 0.915, height: 0.5, top: 0.115 },
      say: <>
        <p className={styles.lead}>Senior product engineer and founder of Lynde Engineering.</p>
        <p>Based in Chicago, building since 2013.</p>
        <p className={styles.start}>
          <button type="button" onClick={to('projects')}>See my work</button>
          <button type="button" onClick={to('hut')}><span aria-hidden="true" />Work with me</button>
        </p>
      </>,
    },
    {
      word: { lines: ['Since 2013'], fill: 0.62, height: 0.4, top: 0.15, align: 'left' },
      // eslint-disable-next-line @next/next/no-img-element
      scene: <img className={styles.photo} src={PERSON.portrait} alt="Aidan Lynde" draggable={false} />,
      say: <>
        <p className={styles.lead}>{PERSON.bio}</p>
        <p>Senior product engineer at Vestian, founder of Lynde Engineering.</p>
        <ul className={styles.icons}>{PERSON.links.map((l) => <li key={l.label}><a href={l.href} title={l.label} aria-label={l.label} {...ext(l.href)}><LinkIcon icon={l.icon} /></a></li>)}</ul>
      </>,
    },
    {
      word: { lines: ['Projects'], fill: 0.88, height: 0.42, top: 0.08 },
      wide: 'pictures',
      say: <>
        <Prints of={PROJECTS} open={open} label="Projects" />
        <p className={styles.links}><button type="button" onClick={() => open({ name: 'research' })}>See my research</button></p>
      </>,
    },
    {
      word: { lines: ['Travel'], fill: 0.46, height: 0.4, top: 0.1, align: 'left' },
      scene: ready('travel') && <Globe index={CHAPTERS.findIndex((c) => c.id === 'travel')} open={(trip) => open({ name: 'map', trip })} />,
      say: <>
        <p className={styles.lead}>{DESTINATIONS.length} places so far.</p>
        <p>Spin the globe and pick one to see my photos.</p>
      </>,
    },
    {
      word: { lines: ['Videos'], fill: 0.5, height: 0.44, top: 0.18, align: 'left' },
      scene: <div className={styles.clips}>
        <PreviewClip near={ready('videos')} file="work" label="The office" />
        <PreviewClip near={ready('videos')} file="wander" label="After hours" />
      </div>,
      say: <>
        <p className={styles.lead}>My YouTube channel. First video coming soon.</p>
        <p>I’d rather make a video than write a post. I’m using YouTube to keep an honest record of what I’m building, what I’m learning and where I’ve been.</p>
      </>,
    },
    {
      word: { lines: ['Tools'], fill: 0.8, height: 0.42, top: 0.05 },
      wide: 'text',
      say: <>
        <p className={styles.lead}>Tools to keep your private things private. They run on your device, so I never see or collect what you put in.</p>
        <Names choose={(slug) => open({ name: 'tool', slug })} />
        <p className={styles.links}>
          <button type="button" onClick={() => open({ name: 'tools' })}>Explore {TOOLS.length - FIRST.length} more tools</button>
          <button type="button" onClick={() => open({ name: 'private' })}>Proof I don’t collect anything</button>
        </p>
      </>,
    },
    {
      word: { lines: ['Audits'], fill: 0.25, height: 0.36, top: 0.08, align: 'left' },
      scene: <Camps />,
      say: <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.lynde} src="/lynde/logo.svg" alt="Lynde Engineering" draggable={false} />
        <p className={styles.lead}>{LYNDE.lead}</p>
        <p>{LYNDE.story}</p>
        <ul className={styles.audits}>{AUDITS.map((a) => <li key={a.name}><strong>{a.question}</strong> <span>{a.name}</span></li>)}</ul>
        <p className={styles.links}>
          <Out href={CALENDLY_URL} className={styles.cta}>{LYNDE.book}</Out>
          <button type="button" onClick={() => open({ name: 'audits' })}>How the audits work</button>
          <Out href={LYNDE.sample}>Sample report</Out>
        </p>
      </>,
    },
    {
      word: { lines: ['4478 m'], fill: 0.915, height: 0.36, top: 0.05 },
      say: <>
        <p className={styles.lead}>Get free tools, project updates and new videos in your inbox.</p>
        <div className={styles.news}><NewsletterForm source="journey" /></div>
        <p>A shop is coming soon: physical products I’m designing for life away from the screen.</p>
        <p className={styles.links}>
          {desktop && <button type="button" onClick={() => commands.send({ type: 'enter', fly: true })}>Play my open-world sports game</button>}
          <Out href={PERSON.links[1].href}>Email me</Out>
        </p>
      </>,
    },
  ];
}
