'use client';
// The trail's elevation profile as one fine line over the bottom of the landscape: progress and navigation. The names of
// the stops come up when you reach for it.
import { forwardRef, useImperativeHandle, useLayoutEffect, useEffect, useRef, useState } from 'react';
import { CHAPTERS, tour } from './chapters';
import { altitudeAt, HIGHEST, LOWEST, MARKS, trailAt } from './progress';
import styles from './tour.module.css';

export type ProfileHandle = { move(pos: number): void };
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const END = MARKS.end;
const metres = (m: number) => { const r = String(Math.round(m)); return `${r.slice(0, -3)}\u2009${r.slice(-3)} m`; };

const Profile = forwardRef<ProfileHandle, { current: number; go: (index: number) => void }>(function Profile({ current, go }, ref) {
  const nav = useRef<HTMLElement>(null), here = useRef<HTMLDivElement>(null), label = useRef<HTMLSpanElement>(null);
  const done = useRef<SVGRectElement>(null);
  const [box, setBox] = useState({ w: 1440, h: 84, base: 34 });
  useIsoLayoutEffect(() => {
    const el = nav.current!;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight, base: parseFloat(getComputedStyle(el).getPropertyValue('--labels')) || 34 });
    const watch = new ResizeObserver(read);
    watch.observe(el); read();
    return () => watch.disconnect();
  }, []);

  const { w, h, base } = box, slim = w < 760, pad = slim ? 0.06 : 0.03;
  const x = (s: number) => w * (pad + (s / END) * (1 - 2 * pad));
  const y = (s: number) => h - base - ((altitudeAt(s) - LOWEST) / (HIGHEST - LOWEST)) * (h - base - 20);

  const move = (pos: number) => {
    const s = trailAt(CHAPTERS, pos), px = x(s);
    if (here.current) here.current.style.transform = `translate(${px.toFixed(1)}px, ${y(s).toFixed(1)}px)`;
    if (label.current) {
      label.current.textContent = metres(altitudeAt(s));
      // keep the reading inside the page at either end
      const nudge = Math.max(40 - px, 0) + Math.min(w - 40 - px, 0);
      label.current.style.transform = `translateX(calc(-50% + ${nudge}px))`;
    }
    done.current?.setAttribute('width', px.toFixed(1));
  };
  useImperativeHandle(ref, () => ({ move }));
  useIsoLayoutEffect(() => { move(tour.at(performance.now()).pos); });

  const points: string[] = [];
  for (let s = 0; s < END; s += 250) points.push(`${x(s).toFixed(1)} ${y(s).toFixed(1)}`);
  points.push(`${x(END).toFixed(1)} ${y(END).toFixed(1)}`);
  const line = `M0 ${y(0).toFixed(1)}L${points.join('L')}L${w} ${(y(END) + 8).toFixed(1)}`;
  const next = CHAPTERS[current + 1];
  return (
    <nav ref={nav} className={styles.profile} data-start={current === 0} aria-label="Stops along the trail" data-nodrag>
      <svg width={w} height={h} aria-hidden="true">
        <clipPath id="walked"><rect ref={done} x="0" y="-20" width="0" height={h + 20} /></clipPath>
        <path className={styles.halo} d={line} />
        <path className={styles.ridge} d={line} />
        <path className={styles.walked} d={`M${points.join('L')}`} clipPath="url(#walked)" />
        {CHAPTERS.map((c) => <circle key={c.id} cx={x(c.at)} cy={y(c.at)} r="3" />)}
      </svg>
      <ol>
        {CHAPTERS.map((c, i) => (
          <li key={c.id} style={{ left: x(c.at) }}>
            <a href={c.slug ? '#' + c.slug : '#'} aria-current={i === current ? 'location' : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                go(i);
              }}><span>{c.label}</span></a>
          </li>
        ))}
      </ol>
      {next && <button type="button" className={styles.next} aria-label={`Next: ${next.label}`} onClick={() => go(Math.min(tour.last, tour.target + 1))}>{next.label} <span aria-hidden="true">↓</span></button>}
      <div ref={here} className={styles.here} aria-hidden="true"><span ref={label} /></div>
    </nav>
  );
});
export default Profile;
