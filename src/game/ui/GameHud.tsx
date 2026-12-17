'use client';
// Explore mode's HUD: everything on screen while you play. The way in lives in the tour's HUD row (ExploreEntry,
// rendered by the overlay); this takes over once the game starts. It never touches the world: it reads gameStore
// (React) and `live` (per frame, in its own animation loops) and sends `commands`.
//   top left, under the tour's altimeter: back to the tour
//   top right, under the season toggle: the minimap, speed, the map button
//   bottom left: activity chips and the controls button; bottom centre: the prompt; top centre: toasts
//   left: a checkpoint's card; over everything: the full map (M) and the controls card (H)
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { initialSeason, SEASON_EVENT, type Season } from '@/journey/Overlay';
import { commands, gameStore, live, mapContext, useGame } from '../store';
import type { Activity } from '../types';
import Controls from './Controls';
import GameCard from './GameCard';
import MapView from './MapView';
import Minimap from './Minimap';
import { ensureMapArt, type MapArt } from './mapArt';
import styles from './hud.module.css';

const HELP_SEEN = 'journey-explore-help';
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
  return <Hud leaving={mode === 'leaving'} />;
}

function Hud({ leaving }: { leaving: boolean }) {
  const activity = useGame((s) => s.activity);
  const can = useGame((s) => s.can);
  const prompt = useGame((s) => s.prompt);
  const card = useGame((s) => s.card);
  const toast = useGame((s) => s.toast);
  const mapOpen = useGame((s) => s.mapOpen);
  const discovered = useGame((s) => s.discovered);
  const season = useSeason();
  const { art, ctx } = useMapArt();
  const checkpoints = ctx?.checkpoints ?? [];
  const [help, setHelp] = useState<'first' | 'open' | null>(null);
  const speed = useRef<HTMLSpanElement>(null);
  const helpRef = useRef(help);
  helpRef.current = help;
  const mapRef = useRef(mapOpen);
  mapRef.current = mapOpen;

  // the controls card the first time you enter
  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem(HELP_SEEN) === '1'; } catch { /* private mode */ }
    if (!seen) setHelp('first');
    // a button pressed to get here (the tour's Explore) must not keep the focus: Space would press it again
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, []);
  const closeHelp = () => {
    setHelp(null);
    try { localStorage.setItem(HELP_SEEN, '1'); } catch { /* private mode */ }
  };
  const closeHelpRef = useRef(closeHelp);
  closeHelpRef.current = closeHelp;

  // keys the HUD owns, ahead of the game's input layer (capture phase): H / ? toggle the controls card, Esc closes it
  // first; Tab and Enter / Space on a focused HUD control keep their usual meaning (and Tab stays inside the map)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t?.closest('input, textarea, select, [contenteditable]')) return;
      if ((e.code === 'KeyH' || e.key === '?') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.repeat) return;
        if (helpRef.current) closeHelpRef.current(); else setHelp('open');
        return;
      }
      if (e.key === 'Escape' && helpRef.current && !mapRef.current) {
        e.stopPropagation(); e.preventDefault();
        closeHelpRef.current();
        return;
      }
      const inHud = !!t?.closest('[data-hud]');
      if (e.key === 'Tab' && (inHud || mapRef.current)) {
        e.stopPropagation();
        const box = document.querySelector<HTMLElement>('[data-hud][role="dialog"]');
        if (mapRef.current && box) {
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
    let raf = 0, last = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = String(Math.round(Math.abs(live.speed) * 3.6));
      if (t !== last && speed.current) { last = t; speed.current.textContent = t; }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const sport: Activity = season === 'winter' ? 'ski' : 'bike';
  const ride = activity === 'glide' || activity === 'climb' || activity === 'lift';
  const qTarget: Activity | null = activity === 'foot' ? sport : activity === sport ? 'foot' : null;
  const chips: Activity[] = ['foot', sport];
  const setActivity = (a: Activity) => commands.send({ type: 'activity', activity: a });
  const openMap = () => commands.send({ type: 'map', open: !gameStore.get().mapOpen });

  return (
    <div className={`${styles.hud} ${leaving ? styles.hudOut : ''}`}>
      <div className={styles.topLeft} data-hud data-nodrag>
        <button type="button" className={styles.chip} onClick={(e) => { release(e); commands.send({ type: 'leave' }); }}>
          <span aria-hidden>←</span> Back to tour <kbd>Esc</kbd>
        </button>
      </div>

      <div className={styles.right} data-hud data-nodrag>
        <Minimap art={art} season={season} discovered={discovered} checkpoints={checkpoints} onOpen={openMap} />
        <div className={styles.under}>
          <span className={styles.speed} aria-label="Speed">
            <span ref={speed}>0</span><span className={styles.unit}> km/h</span>
          </span>
          <button type="button" className={styles.chip} onClick={(e) => { release(e); openMap(); }}>Map <kbd>M</kbd></button>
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
                {qTarget === a && <kbd>Q</kbd>}
              </button>
            );
          })}
          {ride && <span className={`${styles.act} ${styles.actOn}`} aria-current="true">{NAMES[activity]}</span>}
        </div>
        <button type="button" className={styles.chip} onClick={(e) => { release(e); if (help) closeHelp(); else setHelp('open'); }} aria-expanded={!!help}>
          Controls <kbd>H</kbd>
        </button>
      </div>

      {prompt && (
        <div className={styles.prompt} role="status">
          <kbd>{prompt.key}</kbd>{prompt.label}
        </div>
      )}
      {toast && <div className={styles.toast} role="status" key={toast}>{toast}</div>}
      {card && !mapOpen && <GameCard id={card} />}
      {help && !mapOpen && <Controls activity={activity} season={season} first={help === 'first'} onClose={closeHelp} />}
      {mapOpen && <MapView art={art} season={season} discovered={discovered} checkpoints={checkpoints} />}
    </div>
  );
}
