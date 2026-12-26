'use client';
// What each stop says: its big word, anything placed on the picture, and the reading on the paper below. In the order
// of CHAPTERS.
import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CALENDLY_URL, PACKAGES } from '@/app/routes/consulting/offers';
import NewsletterForm from '@/app/components/landing/NewsletterForm';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import { commands } from '@/game/store';
import { ext, PreviewClip } from './cards';
import { CHAPTERS, PERSON, PROJECTS, RESEARCH_PROJECTS } from './chapters';
import type { SheetView } from './Sheet';
import { routeMarks, type Word } from './words';
import styles from './tour.module.css';

type Stop = { word: Word; scene?: ReactNode; foot: ReactNode; kind?: 'lists' | 'places' | 'tools' };
type Project = (typeof PROJECTS | typeof RESEARCH_PROJECTS)[number];

/** titles too long to stand behind a mountain on one line */
const SPLIT: Record<string, Partial<Word>> = {
  learning: { lines: ['Federated', 'learning'] },
  ml: { lines: ['Machine', 'learning'] },
  energy: { lines: ['Energy'] },
  econometrics: { lines: ['Econometrics'] },
};

const HOME = DESTINATIONS.find((d) => d.name.startsWith('Zermatt'))!;
const PLACES = ['Zermatt', 'Chamonix', 'Ljubljana', 'Naples', 'Ha Long Bay', 'Moab', 'Seoul', 'Tokyo']
  .map((n) => DESTINATIONS.find((d) => d.name.startsWith(n)))
  .filter((d): d is Destination => !!d);
const place = (d: Destination) => d.name.split(',')[0];
function kmFrom(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
}
const thousands = (n: number) => String(n).replace(/(\d)(\d{3})$/, '$1\u2009$2');

const Out = ({ href, children, className }: { href: string; children: ReactNode; className?: string }) =>
  <a href={href} className={className} {...ext(href)}>{children}</a>;

/** The three ways to hire me, as camps on the way up the Matterhorn. */
const CAMPS = [2, 4, 6];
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

function ProjectText({ project: p }: { project: Project }) {
  const facts = ['role' in p && p.role, 'year' in p && p.year, p.status, 'services' in p && p.services.join(', '), 'stack' in p && p.stack.replaceAll(' · ', ', ')];
  return (
    <div className={styles.text} aria-live="polite">
      <p className={styles.lead}>{p.summary}</p>
      <p>{p.story}</p>
      <p>{facts.filter(Boolean).join('. ')}.{'disclosure' in p && ` ${p.disclosure}`}</p>
      <p className={styles.links}>{p.links.map(([label, href]) => <Out key={href} href={href}>{label}</Out>)}</p>
    </div>
  );
}

export function useStops({ go, open, desktop, near }: {
  go: (index: number) => void; open: (view: SheetView) => void; desktop: boolean; near: number;
}): Stop[] {
  const [research, setResearch] = useState(false);
  const [project, setProject] = useState<Project>(PROJECTS[0]);
  const [trip, setTrip] = useState(PLACES[0]);
  const to = (id: string) => () => go(CHAPTERS.findIndex((c) => c.id === id));
  /** pictures load once their stop is next in line, and stay */
  const reached = useRef(0);
  reached.current = Math.max(reached.current, near + 1);
  const ready = (id: string) => CHAPTERS.findIndex((c) => c.id === id) <= reached.current;
  const projects: readonly Project[] = research ? RESEARCH_PROJECTS : PROJECTS;

  return [
    {
      word: { lines: ['Aidan Lynde'], tall: ['Aidan', 'Lynde'], fill: 0.915, height: 0.62, top: 0.045 },
      foot: <>
        <p className={styles.lead}>Senior product engineer and founder of Lynde Engineering.</p>
        <div>
          <p>Based in Chicago, building since 2013.</p>
          <p className={styles.links}>
            <button type="button" onClick={to('projects')}>See my work</button>
            <button type="button" onClick={to('hut')}>Work with me</button>
          </p>
        </div>
      </>,
    },
    {
      word: { lines: ['Since 2013'], tall: ['Since', '2013'], fill: 0.66, height: 0.5, top: 0.07, align: 'left' },
      // eslint-disable-next-line @next/next/no-img-element
      scene: <img className={styles.photo} src={PERSON.portrait} alt="Aidan Lynde" />,
      foot: <>
        <p className={styles.lead}>{PERSON.bio}</p>
        <div>
          <p>Senior product engineer at Vestian, founder of Lynde Engineering. Next stop: Puerto Escondido, Mexico.</p>
          <p className={styles.links}>{PERSON.links.map((l) => <Out key={l.label} href={l.href}>{l.label}</Out>)}</p>
        </div>
      </>,
    },
    {
      word: { lines: [project.title], fill: 0.915, height: 0.56, top: 0.045, ...SPLIT[project.id] },
      kind: 'lists',
      foot: <>
        <div>
          <ul className={styles.pick}>
            {projects.map((p) => (
              <li key={p.id}><button type="button" aria-pressed={p === project} onClick={() => setProject(p)}>
                <strong>{p.title}</strong> <span>{'role' in p && 'year' in p ? `${p.role}, ${p.year}` : p.status}</span>
              </button></li>
            ))}
          </ul>
          <p className={styles.links}>
            <button type="button" onClick={() => { setResearch(!research); setProject(research ? PROJECTS[0] : RESEARCH_PROJECTS[0]); }}>
              {research ? 'Back to products' : 'Research projects'}
            </button>
          </p>
        </div>
        <ProjectText key={project.id} project={project} />
      </>,
    },
    {
      word: { lines: place(trip) === 'Ha Long Bay' ? ['Ha Long', 'Bay'] : [place(trip)], fill: 0.66, height: 0.29, top: 0.04, align: 'left' },
      kind: 'places',
      scene: ready('travel') && (
        <button type="button" className={styles.photo} onClick={() => open({ name: 'map', trip })} aria-label={`More photos from ${place(trip)}`}>
          <Image key={trip.name} src={trip.images[0]} alt="" fill sizes="360px" />
        </button>
      ),
      foot: <>
        <ul className={styles.pick}>
          {PLACES.map((d) => (
            <li key={d.name}><button type="button" aria-pressed={d === trip} onClick={() => setTrip(d)}>
              <strong>{place(d)}</strong> <span>{d === HOME ? 'here' : `${thousands(kmFrom(HOME.coordinates, d.coordinates))} km`}</span>
            </button></li>
          ))}
        </ul>
        <div key={trip.name} className={styles.text} aria-live="polite">
          <p>{trip.description}</p>
          <p className={styles.links}><button type="button" onClick={() => open({ name: 'map' })}>All {DESTINATIONS.length} places on the globe</button></p>
        </div>
      </>,
    },
    {
      word: { lines: ['Videos'], fill: 0.62, height: 0.56, top: 0.045, align: 'left' },
      scene: <div className={styles.clips}>
        <PreviewClip near={ready('videos')} file="work" label="The office" />
        <PreviewClip near={ready('videos')} file="wander" label="After hours" />
      </div>,
      foot: <>
        <p className={styles.lead}>My YouTube channel. First video coming soon.</p>
        <p>I’d rather make a video than write a post. I’m using YouTube to keep an honest record of what I’m building, what I’m learning and where I’ve been.</p>
      </>,
    },
    {
      word: { lines: ['Tools'], fill: 0.9, height: 0.62, top: 0.02 },
      kind: 'tools',
      foot: <>
        <button type="button" onClick={() => open({ name: 'converter' })}>
          <strong className={styles.lead}>HEIC to PNG</strong><span>Convert photos right in your browser.</span><u>Free</u>
        </button>
        <a href="/training" target="_blank" rel="noreferrer"><strong className={styles.lead}>My Gym Tracker</strong><u>Sign in</u></a>
        <a href="/routes/crm" target="_blank" rel="noreferrer"><strong className={styles.lead}>Lynde CRM</strong><u>Sign in</u></a>
        <p>Sometimes I’d rather spend a weekend building a tool than pay for another subscription. More free developer tools are coming soon.</p>
      </>,
    },
    {
      word: { lines: ['Ship', 'it'], tall: ['Ship it'], fill: 0.31, height: 0.7, top: 0.05, align: 'left' },
      scene: <Camps />,
      foot: <>
        <div>
          <p className={styles.lead}>Ready to get your prototype into people’s hands? I’ll audit your code, build what’s missing and launch it with you.</p>
          <ul className={styles.prices}>
            {PACKAGES.slice(0, 3).map((p) => <li key={p.name}><strong>{p.name}</strong> {p.meta[0]}, {p.price}</li>)}
          </ul>
        </div>
        <div>
          <p className={styles.links}>
            <Out href={CALENDLY_URL} className={styles.cta}>Book a free call</Out>
            <button type="button" onClick={() => open({ name: 'services' })}>Services and pricing</button>
            <button type="button" onClick={() => open({ name: 'estimate' })}>Estimate your project</button>
          </p>
          <p>The call takes 30 minutes. We’ll pick a scope and a price together.</p>
        </div>
      </>,
    },
    {
      word: { lines: ['4478 m'], fill: 0.915, height: 0.4, top: 0.04 },
      foot: <>
        <div className={styles.news}>
          <p>Get free tools and resources, project updates and new videos in your inbox.</p>
          <NewsletterForm source="journey" />
        </div>
        <div>
          <p>A shop is coming soon: physical products I’m designing for life away from the screen.</p>
          <p className={styles.links}>
            {desktop && <button type="button" onClick={() => commands.send({ type: 'enter', fly: true })}>Play my open-world sports game</button>}
            <Out href={PERSON.links[1].href}>Email me</Out>
          </p>
        </div>
      </>,
    },
  ];
}
