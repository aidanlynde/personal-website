'use client';
// A full sheet of the same paper for the things that need room: a project, the travel albums, the audits
// and the tools.
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { CALENDLY_URL } from '@/app/routes/consulting/offers';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import { AUDITS, LYNDE, PAGES, STEPS } from './audits';
import { Cover } from './cards';
import { PROJECTS, RESEARCH_PROJECTS } from './chapters';
import { Out, Prints, type Project } from './stops';
import Shelf from '@/tools/Shelf';
import { Proof } from '@/tools/Private';
import Tool from '@/tools/Tool';
import { find } from '@/tools/list';
import styles from './sheet.module.css';

const isResearch = (p: Project) => (RESEARCH_PROJECTS as readonly Project[]).includes(p);
const TravelMap = dynamic(() => import('./TravelMap'), { ssr: false, loading: () => <div className={styles.loading} /> });

export type SheetView = { name: 'project'; project: Project } | { name: 'research' } | { name: 'map'; trip: Destination } | { name: 'audits' } | { name: 'tools' } | { name: 'private' } | { name: 'tool'; slug: string };
const TITLES: Record<Exclude<SheetView['name'], 'project' | 'tool'>, string> = { research: 'Research', map: `${DESTINATIONS.length} places so far`, audits: 'Lynde Engineering', tools: 'Tools', private: 'I don’t collect anything' };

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
    if (view?.name !== 'tool') return;
    document.documentElement.dataset.busy = 'true'; // the landscape holds still
    return () => { delete document.documentElement.dataset.busy; };
  }, [view]);
  return (
    <dialog ref={dialog} className={styles.sheet} aria-labelledby="sheet-title" onClose={() => show(null)}
      onClick={(e) => { if (e.target === e.currentTarget && view?.name !== 'tool') show(null); /* a stray click must not lose someone's work */ }}>
      {view && (
        <div className={styles.page} data-view={view.name}>
          <header>
            <h2 id="sheet-title">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {view.name === 'project' ? view.project.title : view.name === 'tool' ? find(view.slug)?.name : view.name === 'audits' ? <img src="/lynde/logo.svg" alt={TITLES.audits} /> : TITLES[view.name]}
            </h2>
            {view.name === 'project' && isResearch(view.project) && <button type="button" onClick={() => show({ name: 'research' })}>All research</button>}
            {view.name === 'tool' && <button type="button" onClick={() => show({ name: 'tools' })}>All tools</button>}
            <button type="button" onClick={() => show(null)}>Close</button>
          </header>
          <div ref={scroller} className={styles.body}>
            {view.name === 'project' && <About project={view.project} show={show} />}
            {view.name === 'research' && <Prints of={RESEARCH_PROJECTS} open={show} label="Research" />}
            {view.name === 'map' && <TravelMap initial={view.trip} back={() => show(null)} />}
            {view.name === 'audits' && <Audits />}
            {view.name === 'tools' && <Shelf more choose={(slug) => show({ name: 'tool', slug })} why={() => show({ name: 'private' })} />}
            {view.name === 'private' && <><p className={styles.summary}>The tools run on your device. I can’t see your files, passwords or anything else you put in. You don’t have to take my word for it.</p><Proof /></>}
            {view.name === 'tool' && <Tool slug={view.slug} />}
          </div>
        </div>
      )}
    </dialog>
  );
}
