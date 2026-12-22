'use client';
import { RideSound } from '../downhill/Sound';
import { useEffect, useReducer, useRef } from 'react';
import type { Run } from '../downhill/Run';
import { DROP, GATES, JUMPS, LENGTH, SPLIT, timeLabel, direction } from '../downhill/course';
import { commands } from '../store';
import styles from './run.module.css';

function cue(run: Run) {
  const { d, lane, gate } = run;
  if (d > SPLIT[0] - 78 && d < SPLIT[0]) return '← Gate + jump   /   Bypass →';
  const lip = JUMPS.find(x => x > d && x - d < 32 && (x !== 990 || lane < 0));
  if (lip) return lip - d <= 9 ? '↑ Space now!' : 'Jump · ' + Math.ceil(lip - d) + ' m';
  if (d >= SPLIT[0] && d < 974 && lane > 0) return 'High line';
  const next = GATES[gate];
  if (!next) return 'Finish · ' + Math.ceil(LENGTH - d) + ' m';
  // A short lookahead avoids telling riders to turn before the entry gate.
  const bend = Math.sin(direction(d + Math.max(12, run.speed * .65)) - direction(d));
  if (Math.abs(bend) > .16) return (bend < 0 ? '↶ Left' : 'Right ↷') + (Math.abs(bend) > .34 && run.speed > 21 ? ' · Brake' : ' · Bend');
  return 'Gate ' + (gate + 1) + ' · ' + Math.ceil(next[0] - d) + ' m';
}

export default function RunHud({ run }: { run: Run }) {
  const [, refresh] = useReducer(n => n + 1, 0);
  const audio = useRef<RideSound | null>(null);
  useEffect(() => () => { audio.current?.dispose(); }, []);
  function toggleSound() {
    if (audio.current) {
      audio.current.dispose();
      audio.current = null;
    } else if (typeof AudioContext !== 'undefined') audio.current = new RideSound();
    refresh();
  }
  useEffect(() => {
    let last = '';
    const id = setInterval(() => {
      const stamp = run.phase + run.elapsed;
      if (last !== stamp) {
        last = stamp;
        audio.current?.update(run);
        refresh();
      }
    }, 50);
    return () => clearInterval(id);
  }, [run]);
  const goal = [75, 65, 55].find(seconds => !run.best || run.best.time >= seconds);
  const ready = run.phase === 'ready', done = run.phase === 'finished';
  const button = (type: 'toggleRun' | 'quitRun' | 'restart', label: string) =>
    <button type="button" onClick={e => { e.currentTarget.blur(); commands.send({ type }); }}>{label}</button>;
  return <div className={styles.hud} data-downhill data-hud data-nodrag>
    {run.phase === 'crashed' ? <div role="status" className={styles.cue}>
      Wipeout · {run.message}
    </div> : run.phase === 'riding' ? <>
      <div className={styles.bar}>
        <span><b>{timeLabel(run.elapsed)}</b> {run.previous && <em>{run.delta > 0 ? '+' : ''}{run.delta.toFixed(2)} s</em>}</span>
        <span>{run.hits}/{GATES.length} gates</span>
        <span><b>{Math.round(run.speed * 3.6)}</b> km/h</span>
        <div className={styles.rail}>
          <div style={{ width: 100 * run.d / LENGTH + '%' }} />
          {GATES.map(([s]) => <i key={s} style={{ left: 100 * s / LENGTH + '%' }}/>)}
        </div>
      </div>
      <div className={styles.cue}>{cue(run)}</div>
      <div className={styles.foot}>
        {button('toggleRun','Esc · Pause')}
        <strong>{run.until > run.elapsed ? run.message : run.air > .1 ? 'Airborne' : run.boost > 0 ? '↯ Boost' : ''}</strong>
        {button('restart','X · Retry')}
      </div>
    </> : <section className={styles.panel}>
      <div>Schwarzsee · {(LENGTH / 1000).toFixed(2)} km · ↓ {DROP} m</div>
      <h2>{done ? timeLabel(run.elapsed) : ready ? 'Schwarzsee Rush' : 'Ride paused'}</h2>
      {done ? <>
        <strong>{run.record ? 'Personal best' : 'Finish'} {run.previous && ' · ' + (run.delta > 0 ? '+' : '') + run.delta.toFixed(3) + ' s'}</strong>
        <p>{run.hits}/{GATES.length} gates · {run.longest} in a row<br/>{Math.round(run.peak * 3.6)} km/h peak · {run.airtime.toFixed(1)} s airborne</p>
      </> : <p>Steer into bends. Link gates for speed. Hop at the lip.<br/>A / D steer · W tuck · S brake · Space hop</p>}
      <div className={styles.stats}>
        {run.best && <span>Best · {timeLabel(run.best.time)}</span>}
        <span>{goal ? 'Beat ' + timeLabel(goal).slice(0,4) : '◆ Sub-55 club'}</span>
      <button className={styles.sound} type="button" aria-pressed={!!audio.current}
        onClick={e => { e.currentTarget.blur(); toggleSound(); }}>
        Sound {audio.current ? 'on' : 'off'}
      </button>
      </div>
      <footer>
        {button('quitRun', 'Free roam')}
        {!ready && !done && button('restart', 'Retry · R')}
        {button('toggleRun', done ? 'Ride again · R' : ready ? 'Launch · W' : 'Resume · Esc')}
      </footer>
    </section>}
  </div>;
}
