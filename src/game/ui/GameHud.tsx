'use client';
// Explore mode's HUD: everything on screen while you play. The way in lives in the tour's HUD row (ExploreEntry,
// rendered by the overlay); this takes over once the game starts. It never touches the world: it reads gameStore
// (React) and `live` (per frame, in its own animation loops) and sends `commands`.
//   top left, under the tour's altimeter: back to the tour
//   top right, under the season toggle: the minimap, speed, the map button
//   bottom left: activity chips and the controls button; bottom centre: the prompt
//   only one of the checkpoint reader, full map, controls or play HUD is mounted at a time.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { initialSeason, SEASON_EVENT, type Season } from '@/journey/Overlay';
import { commands, gameStore, live, mapContext, useGame } from '../store';
import { SKI_EQUIP_HEIGHT, type Activity } from '../types';
import Controls from './Controls';
import RunHud from './RunHud';
import { descentLabel } from '../hornli';
import { SHORE, shoreDistance } from '../lakeshore';
import { CHECKPOINTS } from '../checkpoints';
import GameCard from './GameCard';
import MapView from './MapView';
import Minimap from './Minimap';
import { ensureMapArt, type MapArt } from './mapArt';
import styles from './hud.module.css';

const NAMES: Record<Activity, string> = { foot: 'Foot', bike: 'Bike', ski: 'Ski', glide: 'Paraglide', climb: 'Climb', lift: 'Lift' };

function useSeason() {
  const [s, setS] = useState<Season>('summer');
  useEffect(() => {
    setS(initialSeason());
    const on = (e: Event) => setS((e as CustomEvent<Season>).detail);
    addEventListener(SEASON_EVENT, on);
    return () => removeEventListener(SEASON_EVENT, on);
  }, []);
  return s;
}

/** The map art, built (once, in slices) as soon as the game has published its data. */
function useMapArt() {
  const ctx = useSyncExternalStore(mapContext.subscribe, mapContext.get, () => null);
  const [art, setArt] = useState<MapArt | null>(null);
  useEffect(() => {
    if (!ctx) return;
    let alive = true;
    ensureMapArt()?.then((a) => { if (alive) setArt(a); }, () => {});
    return () => { alive = false; };
  }, [ctx]);
  return { art, ctx };
}

/** blur a button after a mouse click, so Space and Enter go back to the game instead of pressing it again */
const release = (e: React.MouseEvent<HTMLElement>) => { if (e.detail > 0) e.currentTarget.blur(); };

export default function GameHud() {
  const mode = useGame((s) => s.mode);
  if (mode === 'tour') return null;
  return <Hud />;
}

function Hud() {
  const activity = useGame((s) => s.activity);
  const can = useGame((s) => s.can);
  const prompt = useGame((s) => s.prompt);
  const run = useGame(s => s.run);
  const card = useGame((s) => s.card);
  const mapOpen = useGame((s) => s.mapOpen);
  const discovered = useGame((s) => s.discovered);
  const season = useSeason();
  const { art, ctx } = useMapArt();
  const checkpoints = ctx?.checkpoints ?? [];
  const help = useGame(s => s.helpOpen);
  const busy = useGame(s => s.mode !== 'explore' || s.traveling);
  const nearby = useGame(s => s.nearby);
  const place = CHECKPOINTS.find(c => c.id === nearby);
  const [hideWalk, setHideWalk] = useState(false);
  const shore = nearby === 'stellisee' && !hideWalk && (activity === 'foot' || activity === 'bike' || activity === 'ski');
  const distance = useRef<HTMLSpanElement>(null);
  const [reached, setReached] = useState(false);
  const hint = useRef<HTMLDivElement>(null);
  const descent = useRef<HTMLSpanElement>(null);
  const clearance = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const flight = useRef<HTMLSpanElement>(null);
  const speed = useRef<HTMLSpanElement>(null);
  useEffect(() => { (document.activeElement as HTMLElement | null)?.blur?.(); }, []);
  const closeHelp = () => commands.send({ type: 'help', open: false });

  // Capture HUD shortcuts before the game handles movement.
  // Tab and Enter / Space on a focused HUD control keep their usual meaning (and Tab stays inside the map)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = gameStore.get();
      if (ui.run || ui.card || ui.traveling || ui.mode !== 'explore') return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t?.closest('input, textarea, select, [contenteditable]')) return;
      if ((e.code === 'KeyH' || e.key === '?') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.repeat) return;
        if (!ui.mapOpen) commands.send({ type: 'help', open: !ui.helpOpen });
        return;
      }
      const inHud = !!t?.closest('[data-hud]');
      if (e.key === 'Tab' && (inHud || ui.mapOpen || ui.helpOpen)) {
        e.stopPropagation();
        const box = document.querySelector<HTMLElement>('[data-hud][role="dialog"]');
        if ((ui.mapOpen || ui.helpOpen) && box) {
          // keep focus inside the map
          const items = Array.from(box.querySelectorAll<HTMLElement>('button, a[href]')).filter((x) => x.offsetParent !== null);
          if (!items.length) return;
          const i = items.indexOf(document.activeElement as HTMLElement);
          const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i < 0 || i === items.length - 1 ? 0 : i + 1);
          e.preventDefault();
          items[next].focus();
        }
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && inHud && t?.closest('button, a[href]')) e.stopPropagation();
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, []);

  // speed, from live, written straight into the DOM
  useEffect(() => {
    if (run || busy || card || help || mapOpen) return;
    let metres = -1;
    let raf = 0, last = '';
    const x = live.pos[0], z = live.pos[2];
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = String(Math.round(Math.abs(live.speed) * 3.6));
      if (descent.current) {
        const [x,,z] = live.pos;
        const label = descentLabel(x, z, live.camYaw, live.speed, live.activity === 'glide');
        if (descent.current.textContent !== label) descent.current.textContent = label;
      }
      if (clearance.current && live.activity === 'glide') {
        const m = Math.round(live.clearance);
        const label = (live.diving && m < 100 && !tip.current ? 'F · Deploy now · ' : '') + m + ' m above ground';
        if (tip.current) {
          const text = live.diving ? (m < 180 ? 'F · Deploy now' : 'A/D · Steer in freefall')
            : live.pos[2] < -10000 ? 'W + Shift · Dive along the ridge'
            : m < 100 ? 'Aim downhill · Skis on touchdown' : 'W + Shift · Descend to Hirli';
          if (tip.current.textContent !== text) tip.current.textContent = text;
        }
        if (clearance.current.textContent !== label) clearance.current.textContent = label;
      }
      if (flight.current && live.activity === 'glide') {
        const name = live.diving ? 'Skydive' : NAMES.glide;
        if (flight.current.textContent !== name) flight.current.textContent = name;
      }
      if (shore) {
        const d = shoreDistance(live.pos[0], live.pos[2]);
        const next = Math.ceil(d);
        if (next !== metres && distance.current) distance.current.textContent = String(next);
        metres = next;
        if (reached ? d > SHORE.radius + 5 : d <= SHORE.radius) setReached(!reached);
      }
      if (hint.current && !hint.current.hidden && (Math.abs(live.speed) > .25 || Math.hypot(live.pos[0]-x, live.pos[2]-z) > .5)) {
        hint.current.hidden = true;
      }
      if (t !== last && speed.current) {
        last = t;
        speed.current.textContent = t;
        speed.current.parentElement?.toggleAttribute('hidden', t === '0');
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, mapOpen, help, card, busy, nearby, shore, reached]);

  if (run) return <RunHud run={run} />;
  const sport: Activity = season === 'winter' ? 'ski' : 'bike';
  const ride = activity === 'glide' || activity === 'climb' || activity === 'lift';
  const qTarget: Activity | null = activity === 'foot' || activity === 'glide' ? sport : activity === sport ? 'foot' : null;
  const chips: Activity[] = activity === 'glide' ? [sport] : ['foot', sport];
  const setActivity = (a: Activity) => commands.send({ type: 'activity', activity: a });
  const openMap = () => commands.send({ type: 'map', open: !gameStore.get().mapOpen });

  if (busy) return null;
  if (card) return <div className={styles.hud}><GameCard summer={season === 'summer'} id={card} /></div>;
  if (mapOpen) return <div className={styles.hud}>
    <MapView art={art} season={season} discovered={discovered} checkpoints={checkpoints} />
  </div>;
  if (help) return <div className={styles.hud}>
    <Controls activity={activity} season={season} onClose={closeHelp} />
  </div>;
  return (
    <div className={styles.hud}>
      <div className={styles.topLeft} data-hud data-nodrag>
        <button type="button" className={styles.chip} onClick={(e) => { release(e); commands.send({ type: 'leave' }); }}>
          <span aria-hidden>←</span> Back to tour <kbd>Esc</kbd>
        </button>
        {!ride && season === 'summer' && <button type="button" className={styles.chip} onClick={e => { release(e); commands.send({ type: 'run' }); }}>Ride downhill ↘</button>}
        {!ride && place && <button type="button" className={styles.chip} onClick={() => commands.send({ type: 'read' })}>
          ◆ Read · {place.section}
        </button>}
      </div>

      <div className={styles.right} data-hud data-nodrag>
        {activity !== 'glide' && <Minimap shore={shore} art={art} season={season} discovered={discovered} checkpoints={checkpoints} onOpen={openMap} />}
        {shore && <div className={styles.walk}>
          {reached ? <button type="button" className={styles.chip} onClick={() => commands.send({ type: 'travel', checkpoint: 'zermatt' })}>
            ✓ Shore · Projects →
          </button> : <span>⚑ Shore · <span ref={distance} /> m</span>}
          <button type="button" aria-label="Hide shore walk" className={styles.chip} onClick={() => setHideWalk(true)}>×</button>
        </div>}
        {live.summitRun && season === 'winter' && (activity === 'glide' || activity === 'ski') &&
          <span ref={descent} className={styles.descent} />}
        {activity === 'glide' && <span ref={clearance} className={styles.clearance} />}
        {live.summitRun && season === 'winter' && activity === 'glide' &&
          <span className={styles.flightTip} ref={tip} />}
        <div className={styles.under}>
          <span className={styles.speed} aria-label="Speed">
            <span ref={speed}>0</span><span className={styles.unit}> km/h</span>
          </span>
          <button type="button" className={styles.chip} onClick={(e) => { release(e); openMap(); }}>Sections & map <kbd>M</kbd></button>
        </div>
      </div>

      <div className={styles.bottomLeft} data-hud data-nodrag>
        <div className={styles.acts} role="group" aria-label="Activity">
          {chips.map((a) => {
            const on = activity === a;
            const ok = on || can[a] === true;
            return (
              <button
                key={a}
                type="button"
                className={`${styles.act} ${on ? styles.actOn : ''}`}
                aria-pressed={on}
                disabled={!ok}
                title={ok ? undefined : a === 'foot' ? 'Not here' : `No ${NAMES[a].toLowerCase()} here`}
                onClick={(e) => { release(e); setActivity(a); }}
              >
                {NAMES[a]}
                {activity === 'glide' && a === 'ski' && !ok
                  ? ` · ≤ ${SKI_EQUIP_HEIGHT} m`
                  : qTarget === a && <kbd>Q</kbd>}
              </button>
            );
          })}
          {ride && <span ref={flight} className={`${styles.act} ${styles.actOn}`} aria-current="true">{NAMES[activity]}</span>}
        </div>
        <button type="button" className={styles.chip} onClick={(e) => { release(e); commands.send({ type: 'help', open: true }); }} aria-haspopup="dialog">
          Controls <kbd>H</kbd>
        </button>
      </div>

      {place && (place.id !== 'stellisee' || (shore && !reached)) && !prompt && activity === 'foot' && (
        <div key={place.id} ref={hint} className={styles.prompt} role="status">
          <kbd>WASD</kbd>{place.hint}
        </div>
      )}
      {prompt && (
        <div className={styles.prompt} role="status">
          {prompt.key && <kbd>{prompt.key}</kbd>}{prompt.label}
        </div>
      )}
    </div>
  );
}
