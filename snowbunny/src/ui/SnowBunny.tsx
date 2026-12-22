'use client';
// The whole app on one page: today's mountain renders behind everything; the title card, HUD, touch controls,
// results and leaderboard sit on top.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { makeCourse, type Course } from '@/game/course';
import { dayNumber, msToTomorrow, todayKey } from '@/game/daily';
import type { Game, Hud } from '@/game/Game';
import { ATTEMPTS, breakdown, type RunSummary } from '@/game/scoring';
import type { Row } from '@/lib/store';
import { Board } from './Board';
import { dayRecord, markPlayed, player, saveDay, setName, streak, type DayRecord } from './local';
import { fmtScore, fmtTime, share, shareText } from './share';
import { Touch } from './Touch';

type Screen = 'title' | 'run' | 'results' | 'board' | 'help';
type BoardData = { top: Row[]; you: Row | null; total: number; loading: boolean; error?: string };

export default function SnowBunny() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game | null>(null);
  const [key] = useState(() => (typeof window !== 'undefined' && new URLSearchParams(location.search).get('day')) || todayKey());
  const course = useMemo<Course>(() => makeCourse(key), [key]);
  const [hud, setHud] = useState<Hud | null>(null);
  const [screen, setScreen] = useState<Screen>('title');
  const [record, setRecord] = useState<DayRecord>({ attempts: 0, best: null, submitted: false });
  const [practice, setPractice] = useState(false);
  const [last, setLast] = useState<{ summary: RunSummary; score: number; official: boolean } | null>(null);
  const [board, setBoard] = useState<BoardData>({ top: [], you: null, total: 0, loading: true });
  const [name, setNameState] = useState('');
  const [touch, setTouch] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const [toast, setToast] = useState('');
  const [, tick] = useState(0);
  const practiceRef = useRef(false);

  useEffect(() => {
    setRecord(dayRecord(key));
    setNameState(player().name);
    setTouch(matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
    const t = setInterval(() => tick(x => x + 1), 1000);
    return () => clearInterval(t);
  }, [key]);

  const loadBoard = useCallback(async () => {
    setBoard(b => ({ ...b, loading: !b.top.length }));
    try {
      const r = await fetch(`/api/leaderboard?day=${key}&player=${player().id}`);
      if (!r.ok) throw new Error();
      const j = await r.json();
      setBoard({ top: j.top, you: j.you, total: j.total, loading: false });
    } catch { setBoard(b => ({ ...b, loading: false, error: 'The leaderboard is taking a snow day. Try again soon.' })); }
  }, [key]);
  useEffect(() => { loadBoard(); }, [loadBoard]);

  // the game itself
  useEffect(() => {
    let disposed = false;
    (async () => {
      const { Game } = await import('@/game/Game');
      if (disposed || !canvas.current) return;
      try {
        const g = new Game(canvas.current, course);
        game.current = g;
        g.subscribe(setHud);
        g.onFinish = (summary, score) => finish(summary, score);
        (window as unknown as { __snowbunny: Game }).__snowbunny = g;
      } catch (e) {
        console.error(e);
        setWebgl(false);
      }
    })();
    return () => { disposed = true; game.current?.dispose(); game.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course]);

  const finish = (summary: RunSummary, score: number) => {
    const official = !practiceRef.current;
    setLast({ summary, score, official });
    markPlayed(key);
    if (official) {
      const r = dayRecord(key);
      const best = !r.best || score > r.best.score ? { score, summary } : r.best;
      const next = { ...r, best };
      saveDay(key, next); setRecord(next);
      submit(summary);
    }
    setTimeout(() => setScreen('results'), 1600);
  };

  const submit = async (summary: RunSummary) => {
    const p = player();
    try {
      const r = await fetch('/api/leaderboard', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ day: key, player: p.id, name: p.name, summary }),
      });
      const j = await r.json();
      if (r.ok) {
        setBoard({ top: j.top, you: j.you, total: j.total, loading: false });
        const rec = { ...dayRecord(key), submitted: true }; saveDay(key, rec); setRecord(rec);
      } else if (j.message) setToast(j.message);
    } catch { setToast('Couldn’t reach the leaderboard. Your score is saved here.'); }
  };

  const rename = async () => {
    if (!dayRecord(key).submitted) return;
    try {
      const r = await fetch('/api/leaderboard', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day: key, player: player().id, name: player().name }) });
      if (r.ok) { const j = await r.json(); setBoard({ top: j.top, you: j.you, total: j.total, loading: false }); }
    } catch { /* try again on the next run */ }
  };

  const play = (asPractice: boolean) => {
    const g = game.current;
    if (!g) return;
    practiceRef.current = asPractice;
    setPractice(asPractice);
    if (g.run.phase !== 'ready') g.restart();
    if (!asPractice) {
      const r = { ...dayRecord(key) }; r.attempts++; saveDay(key, r); setRecord(r);
    }
    setScreen('run');
    g.start();
  };

  const left = Math.max(0, ATTEMPTS - record.attempts);
  const canPlay = left > 0;

  // keyboard: Enter / Space on the title starts; R restarts mid-run (uses an attempt)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input')) return;
      if (screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); play(!canPlay); }
      if (screen === 'run' && e.code === 'KeyR' && hud?.phase !== 'finished') { if (practiceRef.current || canPlay) play(practiceRef.current || !canPlay); }
      if (screen === 'run' && e.code === 'Escape') { setScreen('title'); game.current?.restart(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const n = dayNumber(key);
  const date = new Date(key + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const ms = msToTomorrow();
  const countdown = `${Math.floor(ms / 3600000)}h ${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}m`;
  const s = streak(key);

  const doShare = async (summary: RunSummary) => {
    const r = await share(shareText(course, summary));
    setToast(r === 'copied' ? 'Copied! Paste it anywhere.' : r === 'shared' ? '' : 'Couldn’t share from this browser');
  };
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);

  const saveName = (v: string) => {
    const clean = v.replace(/[^\p{L}\p{N} _.\-']/gu, '').slice(0, 16);
    setNameState(clean); setName(clean);
  };

  return (
    <main className="app">
      <canvas ref={canvas} className="stage" />
      {!webgl && <div className="card center"><h2>This browser can’t draw the mountain</h2><p>Snow Bunny needs WebGL 2. Try a recent Chrome, Safari or Firefox.</p></div>}

      {screen === 'run' && hud && <HudView hud={hud} course={course} practice={practice} touch={touch} />}
      {screen === 'run' && hud && touch && hud.phase !== 'finished' && game.current && (
        <Touch input={game.current.input} mode={hud.gliding ? 'glide' : 'ski'} airborne={hud.airborne} />
      )}

      {screen === 'title' && (
        <div className="overlay">
          <section className="card title">
            <Logo />
            <p className="date">#{n} · {date}</p>
            <h2 className="run-name">{course.name}</h2>
            <p className="conditions"><b>{course.conditions.label}</b> · {course.conditions.blurb}</p>
            <ul className="facts">
              <li><span>{course.rings.length}</span> rings</li>
              <li><span>{course.gates.length}</span> gates</li>
              <li><span>{course.kickers.length}</span> kickers</li>
              <li><span>{(course.length + course.glide) / 1000 >= 1 ? ((course.length + course.glide) / 1000).toFixed(1) + ' km' : course.length + ' m'}</span></li>
            </ul>
            {record.best && <p className="best">Today’s best: <b>{fmtScore(record.best.score)}</b>{s > 1 ? ` · 🔥 ${s}-day streak` : ''}</p>}
            <div className="buttons">
              {canPlay
                ? <button className="btn primary" onClick={() => play(false)}>{record.attempts ? 'Try again' : 'Drop in'}</button>
                : <button className="btn primary" onClick={() => play(true)}>Practice run</button>}
            </div>
            <Dots used={record.attempts} />
            <p className="muted small">{canPlay ? `${left} of ${ATTEMPTS} runs left today · your best counts` : `All runs used · new mountain in ${countdown}`}</p>
            <div className="links">
              <button className="link" onClick={() => setScreen('help')}>How to play</button>
              <button className="link" onClick={() => { loadBoard(); setScreen('board'); }}>Leaderboard</button>
              {record.best && <button className="link" onClick={() => doShare(record.best!.summary)}>Share</button>}
            </div>
          </section>
        </div>
      )}

      {screen === 'help' && (
        <div className="overlay" onClick={() => setScreen('title')}>
          <section className="card help" onClick={e => e.stopPropagation()}>
            <h2>How to play</h2>
            <p>A new mountain every day. Paraglide off the summit, then ski to the finish. You get <b>{ATTEMPTS} runs</b>; your best one goes on the board.</p>
            <h3>🪂 The glide</h3>
            <p>Steer through the <b className="spot">orange ring</b>. Speed bar to drop faster, brake to float. You land on the meadow and the skis go on by themselves.</p>
            <h3>⛷️ The run</h3>
            <p>Pass between the flags for gate points (a streak scores more). Grab carrots. Hit the kickers and do tricks in the air. Land straight! Faster runs earn a time bonus. Wipeouts cost points.</p>
            <table className="keys"><tbody>
              <tr><th>Steer</th><td>A / D · ← →</td><td>drag the pad</td></tr>
              <tr><th>Tuck / speed bar</th><td>Shift · W</td><td>pad up</td></tr>
              <tr><th>Brake / flare</th><td>S · ↓</td><td>pad down</td></tr>
              <tr><th>Jump (hold for a bigger pop)</th><td>Space</td><td>JUMP</td></tr>
              <tr><th>Spin / flip in the air</th><td>J / K</td><td>SPIN / FLIP</td></tr>
              <tr><th>Restart</th><td>R</td><td></td></tr>
            </tbody></table>
            <h3>Points</h3>
            <p className="small">Ring 150 · gate 100 (+25 per streak) · carrot 25 · sky carrot 75 · spin 200 · flip 300, multiplied by the number of tricks in one jump · airtime 40/s · time bonus 10/s under par · wipeout −100.</p>
            <button className="btn" onClick={() => setScreen('title')}>Got it</button>
          </section>
        </div>
      )}

      {screen === 'board' && (
        <div className="overlay" onClick={() => setScreen('title')}>
          <section className="card" onClick={e => e.stopPropagation()}>
            <h2>Today’s leaderboard</h2>
            <p className="muted">#{n} · {course.name}</p>
            <Board {...board} />
            <button className="btn" onClick={() => setScreen('title')}>Back</button>
          </section>
        </div>
      )}

      {screen === 'results' && last && (
        <div className="overlay">
          <section className="card results">
            <p className="date">#{n} · {course.name}{last.official ? '' : ' · practice'}</p>
            <h2 className="big-score">{fmtScore(last.score)}</h2>
            <Breakdown summary={last.summary} par={course.par} />
            {last.official && (
              <label className="name-field">
                <span>Your name on the board</span>
                <input value={name} maxLength={16} placeholder={'Bunny ' + player().id.slice(0, 4).toUpperCase()}
                  onChange={e => saveName(e.target.value)} onBlur={rename} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
              </label>
            )}
            <Board {...board} />
            <div className="buttons">
              <button className="btn primary" onClick={() => doShare(last.official || !record.best ? last.summary : record.best.summary)}>Share</button>
              {left > 0
                ? <button className="btn" onClick={() => play(false)}>Try again ({left} left)</button>
                : <button className="btn" onClick={() => play(true)}>Practice</button>}
            </div>
            <p className="muted small">{left > 0 ? 'Your best run of the day counts.' : `New mountain in ${countdown}`}</p>
            <button className="link" onClick={() => { setScreen('title'); game.current?.restart(); }}>Back to the summit</button>
          </section>
        </div>
      )}
      {toast && <div className="toast-msg">{toast}</div>}
    </main>
  );
}

function Logo() {
  return (
    <h1 className="logo" aria-label="Snow Bunny">
      <span className="l1">SNOW</span><span className="ears" aria-hidden>🐰</span><span className="l2">BUNNY</span>
    </h1>
  );
}

function Dots({ used }: { used: number }) {
  return <div className="dots">{Array.from({ length: ATTEMPTS }, (_, i) => <span key={i} className={i < used ? 'used' : ''} />)}</div>;
}

function Breakdown({ summary, par }: { summary: RunSummary; par: number }) {
  const b = breakdown(summary, par);
  const rows: [string, number][] = [['Rings', b.air], ['Gates', b.gates], ['Tricks & air', b.tricks], ['Carrots', b.carrots], [`Time ${fmtTime(summary.time)}`, b.time], ['Wipeouts', b.crashes]];
  return (
    <table className="breakdown"><tbody>
      {rows.map(([k, v]) => <tr key={k}><th>{k}</th><td className={v < 0 ? 'neg' : ''}>{v > 0 ? '+' : ''}{fmtScore(v)}</td></tr>)}
    </tbody></table>
  );
}

function HudView({ hud, course, practice, touch }: { hud: Hud; course: Course; practice: boolean; touch: boolean }) {
  const hint = hud.phase === 'finished' ? '' : hud.launching ? 'Running off the summit…'
    : hud.gliding ? (touch ? '' : 'A/D steer · W speed bar · S brake · fly through the orange ring')
    : hud.airborne ? (touch ? '' : 'J spin · K flip · land straight!') : (touch ? '' : 'A/D carve · Shift tuck · S brake · Space jump');
  return (
    <div className="hud">
      <div className="hud-top">
        <div className="score"><span className="num">{fmtScore(hud.score)}</span>{hud.chain > 1 && <span className="chain">flow ×{hud.chain}</span>}</div>
        <div className="progress"><div className="bar"><div className="fill" style={{ width: `${hud.progress * 100}%` }} /><span className="bun" style={{ left: `${hud.progress * 100}%` }}>🐰</span></div></div>
        <div className="time">{fmtTime(hud.time)}<span className="par">par {fmtTime(course.par)}</span></div>
      </div>
      {practice && <div className="practice">Practice</div>}
      <div className="toasts">
        {hud.toasts.slice(-4).map(t => (
          <div key={t.id} className={'toast ' + t.kind}>{t.text}{t.points ? <b> {t.points > 0 ? '+' : ''}{t.points}</b> : null}</div>
        ))}
        {hud.trick && <div className="toast trick-live">{hud.trick}</div>}
      </div>
      <div className="speed">{Math.round(hud.speed * 3.6)} <small>km/h</small></div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}
