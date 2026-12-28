'use client';
import { useEffect, useMemo, useState } from 'react';
import { Copy, Field } from '../ui';
import styles from '../tools.module.css';

const KEY = 'tools-zones', COMMON = ['America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Africa/Lagos', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland'];
const city = (z: string) => z.split('/').pop()!.replace(/_/g, ' ');
const hour = (t: Date, z: string) => { const p = new Intl.DateTimeFormat('en-US', { timeZone: z, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(t), g = (k: string) => +p.find((x) => x.type === k)!.value; return g('hour') + g('minute') / 60; };
const when = (t: Date, z: string) => new Intl.DateTimeFormat(undefined, { timeZone: z, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(t);
const iso = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

export default function TimeZones() {
  const [here, setHere] = useState(''), [zones, setZones] = useState<string[]>([]), [date, setDate] = useState(''), [half, setHalf] = useState(20);
  const every = useMemo(() => { try { return (Intl as any).supportedValuesOf('timeZone') as string[]; } catch { return COMMON; } }, []); // eslint-disable-line @typescript-eslint/no-explicit-any
  useEffect(() => {
    const mine = Intl.DateTimeFormat().resolvedOptions().timeZone; let old: string[] = [];
    try { old = (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).filter((z) => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } }); } catch { /* start fresh */ }
    setHere(mine); setDate(iso(new Date())); setHalf(new Date().getHours() * 2);
    setZones(old.length ? old : ['America/New_York', 'Europe/London', 'Asia/Tokyo'].filter((z) => z !== mine));
  }, []);
  const change = (z: string[]) => { setZones(z); try { localStorage.setItem(KEY, JSON.stringify(z)); } catch { /* private mode */ } };
  if (!here || !date) return null;
  const [y, m, d] = date.split('-').map(Number), at = (h: number) => new Date(y, m - 1, d, Math.floor(h / 2), (h % 2) * 30), now = at(half), all = [here, ...zones.filter((z) => z !== here)];
  return (
    <>
      <div className={styles.cols}>
        <Field label="Date">{(id) => <input id={id} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />}</Field>
        <Field label="Add a city">{(id) => (
          <select id={id} value="" onChange={(e) => e.target.value && change([...zones, e.target.value])}>
            <option value="">Choose one</option>
            <optgroup label="Often used">{COMMON.filter((z) => !all.includes(z)).map((z) => <option key={z} value={z}>{city(z)}</option>)}</optgroup>
            <optgroup label="All">{every.filter((z) => !all.includes(z) && z.includes('/')).map((z) => <option key={z} value={z}>{city(z)} ({z.split('/')[0]})</option>)}</optgroup>
          </select>)}</Field>
      </div>
      <Field label="Slide to a time that works">{(id) => <input id={id} type="range" min={0} max={47} value={half} aria-valuetext={when(now, here)} onChange={(e) => setHalf(+e.target.value)} />}</Field>
      <ul className={styles.zones}>
        {all.map((z) => (
          <li key={z}>
            <span><strong>{city(z)}</strong>{z === here && ' (you)'}</span><time>{when(now, z)}</time>
            {z !== here ? <button type="button" aria-label={`Remove ${city(z)}`} onClick={() => change(zones.filter((o) => o !== z))}>×</button> : <i />}
            <span className={styles.hours} aria-hidden="true">{Array.from({ length: 24 }, (_, i) => { const h = hour(at(i * 2), z); return <b key={i} data-h={h >= 9 && h < 17 ? 'work' : h >= 7 && h < 22 ? 'up' : 'night'} data-on={Math.floor(half / 2) === i} onClick={() => setHalf(i * 2)} />; })}</span>
          </li>
        ))}
      </ul>
      <p className={styles.fine}>Dark is 9 to 5, light is awake, empty is the middle of the night.</p>
      <div className={styles.row}><Copy main text={all.map((z) => `${city(z)}: ${when(now, z)}`).join('\n')}>Copy these times</Copy></div>
    </>
  );
}
