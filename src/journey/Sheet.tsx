'use client';
// A full sheet of the same paper for the things that need room: a project, the travel albums, what I charge, the project
// estimate and the photo converter.
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { CALENDLY_URL, FAQS, PACKAGES, PROCESS } from '@/app/routes/consulting/offers';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import { Cover, ext } from './cards';
import { PROJECTS, RESEARCH_PROJECTS } from './chapters';
import { Out, Prints, type Project } from './stops';
import styles from './sheet.module.css';

const isResearch = (p: Project) => (RESEARCH_PROJECTS as readonly Project[]).includes(p);
const TravelMap = dynamic(() => import('./TravelMap'), { ssr: false, loading: () => <div className={styles.loading} /> });
const Calculator = dynamic(() => import('@/app/routes/consulting/calculator/Calculator'));
const Converter = dynamic(() => import('@/app/routes/tools/heictopng/Converter'));

export type SheetView = { name: 'project'; project: Project } | { name: 'research' } | { name: 'map'; trip: Destination } | { name: 'services' } | { name: 'estimate' } | { name: 'converter' };
const TITLES: Record<Exclude<SheetView['name'], 'project'>, string> = { research: 'Research', map: `${DESTINATIONS.length} places so far`, services: 'Lynde Engineering', estimate: 'Estimate your project', converter: 'HEIC to PNG' };

function About({ project: p, show }: { project: Project; show: (view: SheetView) => void }) {
  const all: readonly Project[] = isResearch(p) ? RESEARCH_PROJECTS : PROJECTS;
  const next = all[(all.indexOf(p) + 1) % all.length];
  const facts: [string, string | false][] = [
    ['Role', 'role' in p && [p.role, 'year' in p && p.year].filter(Boolean).join(', ')], [isResearch(p) ? 'When' : 'Status', p.status],
    ['Work', 'services' in p && p.services.join(', ')], [isResearch(p) && p.id !== 'learning' ? 'Course and methods' : 'Built with', 'stack' in p && p.stack.replaceAll(' · ', ', ')],
  ];
  return (
    <div key={p.id} className={styles.about}>
      <div className={styles.picture}><Cover id={p.id} sizes="(max-width: 760px) 100vw, 640px" /></div>
      <div>
        <p className={styles.summary}>{p.summary}</p>
        <p>{p.story}</p>
        {'disclosure' in p && <p>{p.disclosure}</p>}
        <p className={styles.out}>{p.links.map(([label, href]) => <Out key={href} href={href}>{label}</Out>)}</p>
        <dl>{facts.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <button type="button" onClick={() => show({ name: 'project', project: next })}>Next: {next.title}</button>
      </div>
    </div>
  );
}

function Services({ show }: { show: (view: SheetView) => void }) {
  return (
    <>
      <div className={styles.intro}>
        <p>We start with a free 30-minute call. We’ll pick a scope and a price together. You’ll see what’s working each week and get 30 days of support after launch.</p>
        <p>
          <a className={styles.cta} href={CALENDLY_URL} {...ext(CALENDLY_URL)}>Book a free call</a>
          <button type="button" onClick={() => show({ name: 'estimate' })}>Estimate your project</button>
        </p>
      </div>
      <div className={styles.packages}>
        {PACKAGES.map((p) => (
          <section key={p.name}>
            <h3>{p.name}</h3>
            <p className={styles.price}>{p.price}</p>
            <p>{p.meta.join(', ')}</p>
            <p>{p.desc}</p>
            <ul>{p.incl.map((i) => <li key={i}>{i}</li>)}</ul>
          </section>
        ))}
      </div>
      <h3 className={styles.part}>How we’ll work together</h3>
      <ol className={styles.process}>
        {PROCESS.map((p) => <li key={p.n}><h4>{p.title}</h4><p>{p.when.charAt(0) + p.when.slice(1).toLowerCase()}</p><p>{p.desc}</p></li>)}
      </ol>
      <h3 className={styles.part}>Common questions</h3>
      <dl className={styles.faqs}>{FAQS.map((f) => <div key={f.q}><dt>{f.q}</dt><dd>{f.a}</dd></div>)}</dl>
    </>
  );
}

export default function Sheet({ view, show }: { view: SheetView | null; show: (view: SheetView | null) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    if (view && !el.open) el.showModal();
    else if (!view && el.open) el.close();
    scroller.current?.scrollTo(0, 0);
  }, [view]);
  return (
    <dialog ref={dialog} className={styles.sheet} aria-labelledby="sheet-title" onClose={() => show(null)}
      onClick={(e) => { if (e.target === e.currentTarget) show(null); }}>
      {view && (
        <div className={styles.page} data-view={view.name}>
          <header>
            <h2 id="sheet-title">{view.name === 'project' ? view.project.title : TITLES[view.name]}</h2>
            {view.name === 'project' && isResearch(view.project) && <button type="button" onClick={() => show({ name: 'research' })}>All research</button>}
            {view.name === 'estimate' && <button type="button" onClick={() => show({ name: 'services' })}>Services and pricing</button>}
            <button type="button" onClick={() => show(null)}>Close</button>
          </header>
          <div ref={scroller} className={styles.body}>
            {view.name === 'project' && <About project={view.project} show={show} />}
            {view.name === 'research' && <Prints of={RESEARCH_PROJECTS} open={show} label="Research" />}
            {view.name === 'map' && <TravelMap initial={view.trip} back={() => show(null)} />}
            {view.name === 'services' && <Services show={show} />}
            {view.name === 'estimate' && <Calculator embedded />}
            {view.name === 'converter' && <Converter />}
          </div>
        </div>
      )}
    </dialog>
  );
}
