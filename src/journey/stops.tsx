'use client';
// What each stop says: its big word, anything placed on the picture, and a few lines in the mist below. In the order of
// CHAPTERS. Whatever needs more room opens in the sheet.
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CALENDLY_URL, PACKAGES } from '@/app/routes/consulting/offers';
import NewsletterForm from '@/app/components/landing/NewsletterForm';
import { DESTINATIONS } from '@/data/destinations';
import { commands } from '@/game/store';
import { ext, PreviewClip } from './cards';
import { CHAPTERS, PERSON, PROJECTS, RESEARCH_PROJECTS } from './chapters';
import type { SheetView } from './Sheet';
import { routeMarks, type Word } from './words';
import styles from './tour.module.css';

const Globe = dynamic(() => import('./Globe'), { ssr: false });

type Stop = { word: Word; scene?: ReactNode; say: ReactNode };
export type Project = (typeof PROJECTS | typeof RESEARCH_PROJECTS)[number];

/** titles too long to stand behind a mountain on one line */
const SPLIT: Record<string, Partial<Word>> = {
  learning: { lines: ['Federated', 'learning'] },
  ml: { lines: ['Machine', 'learning'] },
  energy: { lines: ['Energy'] },
  econometrics: { lines: ['Econometrics'] },
};

export const Out = ({ href, children, className }: { href: string; children: ReactNode; className?: string }) =>
  <a href={href} className={className} {...ext(href)}>{children}</a>;

/** The three ways to hire me, as camps on the way up the Matterhorn. */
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
          <p><strong>{PACKAGES[i].name}</strong> <span>{PACKAGES[i].meta[0]}, {PACKAGES[i].price}</span></p>
        </div>
      ))}
    </div>
  );
}

export function useStops({ go, open, desktop, near }: {
  go: (index: number) => void; open: (view: SheetView) => void; desktop: boolean; near: number;
}): Stop[] {
  const [research, setResearch] = useState(false);
  const [project, setProject] = useState<Project>(PROJECTS[0]);
  const to = (id: string) => () => go(CHAPTERS.findIndex((c) => c.id === id));
  /** pictures load once their stop is next in line, and stay */
  const reached = useRef(0);
  reached.current = Math.max(reached.current, near + 1);
  const ready = (id: string) => CHAPTERS.findIndex((c) => c.id === id) <= reached.current;
  const projects: readonly Project[] = research ? RESEARCH_PROJECTS : PROJECTS;

  return [
    {
      word: { lines: ['Aidan Lynde'], tall: ['Aidan', 'Lynde'], fill: 0.915, height: 0.5, top: 0.115 },
      say: <>
        <p className={styles.lead}>Senior product engineer and founder of Lynde Engineering.</p>
        <p>Based in Chicago, building since 2013.</p>
        <p className={styles.links}>
          <button type="button" onClick={to('projects')}>See my work</button>
          <button type="button" onClick={to('hut')}>Work with me</button>
        </p>
      </>,
    },
    {
      word: { lines: ['Since 2013'], tall: ['Since', '2013'], fill: 0.62, height: 0.4, top: 0.15, align: 'left' },
      // eslint-disable-next-line @next/next/no-img-element
      scene: <img className={styles.photo} src={PERSON.portrait} alt="Aidan Lynde" draggable={false} />,
      say: <>
        <p className={styles.lead}>{PERSON.bio}</p>
        <p>Senior product engineer at Vestian, founder of Lynde Engineering. Next stop: Puerto Escondido, Mexico.</p>
        <p className={styles.links}>{PERSON.links.map((l) => <Out key={l.label} href={l.href}>{l.label}</Out>)}</p>
      </>,
    },
    {
      word: { lines: [project.title], fill: 0.915, height: 0.42, top: 0.115, ...SPLIT[project.id] },
      say: <>
        <ul className={styles.pick} aria-label={research ? 'Research projects' : 'Products'}>
          {projects.map((p) => (
            <li key={p.id}><button type="button" aria-pressed={p === project} onClick={() => setProject(p)}>{p.title}</button></li>
          ))}
        </ul>
        <div key={project.id} className={styles.fresh} aria-live="polite">
          <p className={styles.lead}>{project.summary}</p>
          <p className={styles.story}>{project.story}</p>
        </div>
        <p className={styles.links}>
          <button type="button" onClick={() => open({ name: 'project', project })}>More about {project.title}</button>
          <button type="button" onClick={() => { setResearch(!research); setProject(research ? PROJECTS[0] : RESEARCH_PROJECTS[0]); }}>
            {research ? 'Products' : 'Research'}
          </button>
        </p>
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
      word: { lines: ['Tools'], fill: 0.8, height: 0.46, top: 0.05 },
      say: <>
        <p className={styles.lead}>Sometimes I’d rather spend a weekend building a tool than pay for another subscription.</p>
        <p>More free developer tools are coming soon.</p>
        <p className={styles.links}>
          <button type="button" onClick={() => open({ name: 'converter' })}>HEIC to PNG, free</button>
          <a href="/training" target="_blank" rel="noreferrer">My Gym Tracker</a>
          <a href="/routes/crm" target="_blank" rel="noreferrer">Lynde CRM</a>
        </p>
      </>,
    },
    {
      word: { lines: ['Ship', 'it'], tall: ['Ship it'], fill: 0.29, height: 0.5, top: 0.06, align: 'left' },
      scene: <Camps />,
      say: <>
        <p className={styles.lead}>Ready to get your prototype into people’s hands? I’ll audit your code, build what’s missing and launch it with you.</p>
        <ul className={styles.prices}>
          {PACKAGES.slice(0, 3).map((p) => <li key={p.name}><strong>{p.name}</strong> {p.meta[0]}, {p.price}</li>)}
        </ul>
        <p className={styles.links}>
          <Out href={CALENDLY_URL} className={styles.cta}>Book a free call</Out>
          <button type="button" onClick={() => open({ name: 'services' })}>Services and pricing</button>
          <button type="button" onClick={() => open({ name: 'estimate' })}>Estimate your project</button>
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
