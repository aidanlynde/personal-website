'use client';
import { useLayoutEffect, useRef } from 'react';
import { CardBuild, CHAPTER_CARDS } from '@/journey/cards';
import { CHECKPOINTS } from '../checkpoints';
import { commands } from '../store';
import styles from './hud.module.css';

export default function GameCard({ id, summer }: { id: string; summer: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const info = CHECKPOINTS.find((c) => c.id === id);
  const Card = info && CHAPTER_CARDS[info.chapter];
  if (!info || !Card) return null;
  const wide = info.chapter === 'travel';
  return (
    <dialog
      ref={dialog}
      onCancel={e => {
        e.preventDefault();
        commands.send({ type: 'closeCard' });
      }}
      className={`${styles.cardPanel} ${wide ? styles.cardWide : ''}`}
      aria-label={`${info.section} at ${info.name}`}
      data-hud data-nodrag
    >
      <div className={styles.cardBar}>
        <span className={styles.cardWhere}>
          <span className={`${styles.diamond} ${styles.diamondOn}`} aria-hidden />
          {info.name} · {info.section}
        </span>
        <button type="button" className={styles.chip} onClick={() => commands.send({ type: 'closeCard' })}>
          Close <kbd>Esc</kbd>
        </button>
      </div>
      <nav className={styles.sections} aria-label="Portfolio sections">
        {CHECKPOINTS.map(stop => (
          <button key={stop.id} type="button" aria-current={stop.id === id ? 'page' : undefined}
            onClick={() => {
              if (stop.id !== id) commands.send({ type: 'travel', checkpoint: stop.id });
            }}>
            {stop.section}
          </button>
        ))}
      </nav>
      <div className={styles.cardScroll} data-lenis-prevent>
        <CardBuild.Provider value={styles.build}>
          <div className={styles.cardHost}>
            <Card />
          </div>
        </CardBuild.Provider>
      </div>
      <div className={styles.cardBar}>
        <button type="button" className={styles.chip} onClick={() => commands.send({ type: 'leave', chapter: info.chapter })}>
          View in tour
        </button>
        {summer && (id === 'stellisee' || id === 'schwarzsee') &&
          <button type="button" className={styles.chip} onClick={() => commands.send({ type: 'run' })}>Ride downhill ↘</button>}
        <button type="button" className={styles.start} onClick={() => commands.send({ type: 'closeCard' })}>
          Start exploring →
        </button>
      </div>
    </dialog>
  );
}
