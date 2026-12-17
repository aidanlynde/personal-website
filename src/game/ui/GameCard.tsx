'use client';
// A checkpoint's card: the same chapter content as the tour's card for it (journey/cards.tsx), in a panel on the left
// so the world stays in view. It scrolls if it is taller than the screen; Esc, the button or walking away closes it.
import { CardBuild, CHAPTER_CARDS } from '@/journey/cards';
import { CHAPTERS } from '@/journey/chapters';
import { CHECKPOINTS } from '../checkpoints';
import { commands } from '../store';
import styles from './hud.module.css';

export default function GameCard({ id }: { id: string }) {
  const info = CHECKPOINTS.find((c) => c.id === id);
  const Card = info && CHAPTER_CARDS[info.chapter];
  if (!info || !Card) return null;
  const i = CHECKPOINTS.indexOf(info);
  const wide = info.chapter === 'travel';
  const label = CHAPTERS.find((c) => c.id === info.chapter)?.label;
  return (
    <aside key={id} className={`${styles.cardPanel} ${wide ? styles.cardWide : ''}`} aria-label={`${info.name}: ${label}`} data-hud data-nodrag>
      <div className={styles.cardBar}>
        <span className={styles.cardWhere}>
          <span className={`${styles.diamond} ${styles.diamondOn}`} aria-hidden />
          {info.name} · {String(i + 1).padStart(2, '0')}/{String(CHECKPOINTS.length).padStart(2, '0')}
        </span>
        <button type="button" className={styles.chip} onClick={() => commands.send({ type: 'closeCard' })}>
          Close <kbd>Esc</kbd>
        </button>
      </div>
      <div className={styles.cardScroll} data-lenis-prevent>
        <CardBuild.Provider value={styles.build}>
          <div className={styles.cardHost}>
            <Card />
          </div>
        </CardBuild.Provider>
      </div>
    </aside>
  );
}
