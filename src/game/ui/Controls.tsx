'use client';
// The controls card: opened on H or ?. Keys for everything, then what the
// movement keys do in each activity (the current one first and marked).
import type { Activity, Season } from '../types';
import styles from './hud.module.css';

const K = ({ k }: { k: string }) => <kbd className={styles.key}>{k}</kbd>;

const air: [string, string][] = [
  ['← →', 'spin'], ['↑ ↓', 'front / backflip'], ['Diagonal', 'cork'], ['Release', 'level out'],
  ['Space', 'random grab in air'], ['E R', 'tweak left / right'], ['T Y', 'tuck / spread'],
];
const ACTS: { a: Activity; name: string; keys: [string, string][]; season?: Season }[] = [
  { a: 'foot', name: 'On foot', keys: [['W A S D', 'walk'], ['Shift', 'run'], ['Space', 'hop']] },
  { a: 'bike', name: 'Bike', season: 'summer', keys: [['W', 'pedal'], ['S', 'brake'], ['A D', 'steer'], ['Shift', 'tuck'], ['Space', 'bunny hop'], ...air] },
  { a: 'ski', name: 'Ski', season: 'winter', keys: [['A D', 'carve'], ['S', 'skid, stop'], ['Shift', 'tuck'], ['W', 'skate'], ['Space', 'hop'], ...air] },
  { a: 'glide', name: 'Paraglide', keys: [['A D', 'bank'], ['W', 'accelerate'], ['Shift', 'dive'], ['S', 'flare'], ['F', 'skydive / deploy'], ['Q', 'equip for landing']] },
  { a: 'climb', name: 'Climb', keys: [['W S', 'up, down'], ['Shift', 'faster']] },
  { a: 'lift', name: 'Lift', keys: [['Space', 'skip ahead']] },
];

export default function Controls({ activity, season, onClose }: { activity: Activity; season: Season; onClose: () => void }) {
  const acts = ACTS.filter((x) => !x.season || x.season === season);
  acts.sort((x, y) => (x.a === activity ? -1 : y.a === activity ? 1 : 0));
  return (
    <section role="dialog" aria-modal="true" className={styles.help} aria-label="Controls" data-hud data-nodrag>
      <div className={styles.helpHead}>
        <p className={styles.kicker}><span className={styles.dash} aria-hidden />Controls</p>
        <button autoFocus type="button" className={styles.chip} onClick={onClose}>Close <kbd>H</kbd></button>
      </div>
      <div className={styles.helpGrid}>
        <ul className={styles.helpKeys}>
          <li><K k="W A S D" /><span>ride · arrows rotate in air</span></li>
          <li><K k="Space" /><span>jump off logs and rails</span></li>
          <li><K k="Drag" /><span>look around</span></li>
          <li><K k="F" /><span>ride a lift, launch, climb</span></li>
          <li><K k="Q" /><span>foot / {season === 'winter' ? 'skis' : 'bike'}</span></li>
          <li><K k="M" /><span>map and quick travel</span></li>
          <li><K k="X" /><span>back to the last safe spot</span></li>
          <li><K k="H" /><span>this card</span></li>
          <li><K k="Esc" /><span>close, then back to the tour</span></li>
        </ul>
        <table className={styles.helpActs}>
          <tbody>
            {acts.map((x) => (
              <tr key={x.a} className={x.a === activity ? styles.helpNow : ''}>
                <th scope="row">{x.name}</th>
                <td>{x.keys.map(([k, d]) => <span key={k + d}><K k={k} />{d}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.helpPad}>Gamepad: left stick moves · RT pedal / speed bar · LT brake · A hop · LB/RB tricks · X interact · Y switch · View map · Menu back · right stick looks.</p>
    </section>
  );
}
