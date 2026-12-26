'use client';
// A full sheet of the same paper for the things that need room: the globe and its albums, what I charge, the project
// estimate and the photo converter.
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { CALENDLY_URL, FAQS, PACKAGES, PROCESS } from '@/app/routes/consulting/offers';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import { ext } from './cards';
import styles from './sheet.module.css';

const TravelMap = dynamic(() => import('./TravelMap'), { ssr: false, loading: () => <div className={styles.loading} /> });
const Calculator = dynamic(() => import('@/app/routes/consulting/calculator/Calculator'));
const Converter = dynamic(() => import('@/app/routes/tools/heictopng/Converter'));

export type SheetView = { name: 'map'; trip?: Destination } | { name: 'services' } | { name: 'estimate' } | { name: 'converter' };
const TITLES = { map: `${DESTINATIONS.length} places so far`, services: 'Lynde Engineering', estimate: 'Estimate your project', converter: 'HEIC to PNG' };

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
            <h2 id="sheet-title">{TITLES[view.name]}</h2>
            {view.name === 'estimate' && <button type="button" onClick={() => show({ name: 'services' })}>Services and pricing</button>}
            <button type="button" onClick={() => show(null)}>Close</button>
          </header>
          <div ref={scroller} className={styles.body}>
            {view.name === 'map' && <TravelMap initial={view.trip} titled={false} />}
            {view.name === 'services' && <Services show={show} />}
            {view.name === 'estimate' && <Calculator embedded />}
            {view.name === 'converter' && <Converter />}
          </div>
        </div>
      )}
    </dialog>
  );
}
