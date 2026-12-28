'use client';
// A full sheet of the same paper for the things that need room: a project, the travel albums, the audits
// and the photo converter.
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { CALENDLY_URL } from '@/app/routes/consulting/offers';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import { AUDITS, LYNDE, PAGES, STEPS } from './audits';
import { Cover } from './cards';
import { PROJECTS, RESEARCH_PROJECTS } from './chapters';
import { Out, Prints, type Project } from './stops';
import styles from './sheet.module.css';

const isResearch = (p: Project) => (RESEARCH_PROJECTS as readonly Project[]).includes(p);
const TravelMap = dynamic(() => import('./TravelMap'), { ssr: false, loading: () => <div className={styles.loading} /> });
const Converter = dynamic(() => import('@/app/routes/tools/heictopng/Converter'));

export type SheetView = { name: 'project'; project: Project } | { name: 'research' } | { name: 'map'; trip: Destination } | { name: 'audits' } | { name: 'converter' };
const TITLES: Record<Exclude<SheetView['name'], 'project'>, string> = { research: 'Research', map: `${DESTINATIONS.length} places so far`, audits: 'Lynde Engineering', converter: 'HEIC to PNG' };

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

/** lynde-engineering.com in short, in its own black, white and one red dot */
function Audits() {
  const book = <Out href={CALENDLY_URL} className={styles.book}>{LYNDE.book}</Out>;
  return (
    <div className={styles.lynde}>
      <section className={styles.hero}>
        <h3>{LYNDE.lead}</h3>
        <span aria-hidden="true" />
        <p>{LYNDE.story}</p>
        {book}
      </section>
      <section className={styles.three}>
        {AUDITS.map((a) => <div key={a.name}><h4>{a.name}</h4><h3>{a.question}</h3><p>{a.answer}</p></div>)}
      </section>
      <section className={styles.report}>
        <h4>A sample report. The company is made up.</h4>
        <h3>This is what you get.</h3>
        <p>The first part is for you, in plain English. The rest is for your AI, with the exact changes and tests. This sample runs 42 pages.</p>
        <Out href={LYNDE.sample} className={styles.book}>Read the full sample</Out>
        <ul tabIndex={0} aria-label="Pages of the sample report">
          {PAGES.map(([file, page, shows]) => (
            <li key={file}>
              <Out href={`${LYNDE.sample}#page=${page}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/lynde/${file}.webp`} width={640} height={828} loading="lazy" alt="" />{shows}
              </Out>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>How it works</h3>
        <ol className={styles.steps}>{STEPS.map(([step, what]) => <li key={step}><h4>{step}</h4><p>{what}</p></li>)}</ol>
        <p>I use AI to look faster, and I check what it finds myself. If I don’t have the expertise to give you a good audit, I’ll tell you.</p>
      </section>
      <section className={styles.close}>
        <h3>Find out where you stand.</h3>
        <p>You work with me, start to finish.</p>
        {book}
        <Out href={LYNDE.site}>lynde-engineering.com</Out>
      </section>
    </div>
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
            <h2 id="sheet-title">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {view.name === 'project' ? view.project.title : view.name === 'audits' ? <img src="/lynde/logo.svg" alt={TITLES.audits} /> : TITLES[view.name]}
            </h2>
            {view.name === 'project' && isResearch(view.project) && <button type="button" onClick={() => show({ name: 'research' })}>All research</button>}
            <button type="button" onClick={() => show(null)}>Close</button>
          </header>
          <div ref={scroller} className={styles.body}>
            {view.name === 'project' && <About project={view.project} show={show} />}
            {view.name === 'research' && <Prints of={RESEARCH_PROJECTS} open={show} label="Research" />}
            {view.name === 'map' && <TravelMap initial={view.trip} back={() => show(null)} />}
            {view.name === 'audits' && <Audits />}
            {view.name === 'converter' && <Converter />}
          </div>
        </div>
      )}
    </dialog>
  );
}
