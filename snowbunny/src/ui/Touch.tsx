'use client';
// Phone controls: a thumb pad anywhere on the left half (drag to steer, up to tuck, down to brake) and buttons on the
// right: JUMP, and SPIN / FLIP for tricks in the air.
import { useEffect, useRef, useState } from 'react';
import type { Input } from '@/game/input';

export function Touch({ input, mode, airborne }: { input: Input; mode: 'glide' | 'ski'; airborne: boolean }) {
  const pad = useRef<{ id: number; x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const [used, setUsed] = useState(false);
  const R = 56;

  useEffect(() => () => { input.touch.x = 0; input.touch.y = 0; }, [input]);

  const down = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    pad.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setKnob({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
    setUsed(true);
  };
  const move = (e: React.PointerEvent) => {
    const p = pad.current;
    if (!p || p.id !== e.pointerId) return;
    let dx = e.clientX - p.x, dy = e.clientY - p.y;
    const m = Math.hypot(dx, dy);
    if (m > R) { dx *= R / m; dy *= R / m; }
    input.touch.x = dx / R; input.touch.y = -dy / R;
    setKnob({ x: p.x, y: p.y, dx, dy });
  };
  const up = (e: React.PointerEvent) => {
    if (pad.current?.id !== e.pointerId) return;
    pad.current = null;
    input.touch.x = 0; input.touch.y = 0;
    setKnob(null);
  };
  const hold = (b: 'jump' | 'spin' | 'flip') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); input.touch[b] = true; input.press(b); },
    onPointerUp: () => { input.touch[b] = false; },
    onPointerCancel: () => { input.touch[b] = false; },
    onPointerLeave: () => { input.touch[b] = false; },
  });

  return (
    <div className="touch">
      <div className="touch-pad" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {knob ? (
          <div className="knob-base" style={{ left: knob.x, top: knob.y }}>
            <div className="knob" style={{ transform: `translate(${knob.dx}px, ${knob.dy}px)` }} />
          </div>
        ) : !used && (
          <div className="pad-hint">{mode === 'glide' ? 'Drag to steer · up: speed · down: brake' : 'Drag to steer · up: tuck · down: brake'}</div>
        )}
      </div>
      {mode === 'ski' && (
        <div className="touch-buttons">
          <div className={'trick-row' + (airborne ? ' live' : '')}>
            <button className="tbtn small" {...hold('spin')}>SPIN</button>
            <button className="tbtn small" {...hold('flip')}>FLIP</button>
          </div>
          <button className="tbtn jump" {...hold('jump')}>JUMP</button>
        </div>
      )}
    </div>
  );
}
