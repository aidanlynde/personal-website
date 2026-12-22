// Controls for keyboard, gamepad and touch.
//   keyboard: A/D or arrows steer, W skate / speed bar, S brake / flare, Shift tuck / dive, Space jump,
//             J spin, K flip, Enter start, R restart
//   gamepad:  left stick, RT speed / skate, LT brake, A jump, X spin, B flip, Start
//   touch:    a thumb pad on the left (drag to steer, up to tuck / speed bar, down to brake),
//             JUMP on the right; in the air the right side shows SPIN and FLIP
import type { InputState } from './sim/common';

const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyJ', 'KeyK', 'Enter', 'KeyR']);
const DEAD = 0.15;

export class Input {
  state: InputState = { move: [0, 0], boost: false, brake: false, jump: false, throttle: 0, brakeAmt: 0 };
  start = false;
  restart = false;
  source: 'keyboard' | 'touch' | 'gamepad' = 'keyboard';
  private down = new Set<string>();
  private edges = new Set<string>();
  /** touch: the thumb pad's offset (-1..1) and the buttons held / pressed */
  touch = { x: 0, y: 0, jump: false, spin: false, flip: false, tuck: false };
  private touchEdges = new Set<string>();
  private padWas: boolean[] = [];

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return;
    if (!KEYS.has(e.code) || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (!e.repeat) this.edges.add(e.code);
    this.down.add(e.code);
    this.source = 'keyboard';
  };
  private onKeyUp = (e: KeyboardEvent) => { this.down.delete(e.code); };
  private onBlur = () => { this.down.clear(); this.touch = { x: 0, y: 0, jump: false, spin: false, flip: false, tuck: false }; };

  attach() {
    addEventListener('keydown', this.onKeyDown);
    addEventListener('keyup', this.onKeyUp);
    addEventListener('blur', this.onBlur);
  }
  detach() {
    removeEventListener('keydown', this.onKeyDown);
    removeEventListener('keyup', this.onKeyUp);
    removeEventListener('blur', this.onBlur);
  }

  /** from the touch overlay */
  press(button: 'jump' | 'spin' | 'flip' | 'start') { this.touchEdges.add(button); this.source = 'touch'; }

  poll() {
    const d = this.down, e = this.edges, s = this.state, t = this.touch, te = this.touchEdges;
    const k = (...c: string[]) => c.some(x => d.has(x));
    let mx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    let my = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
    let boost = k('ShiftLeft', 'ShiftRight'), brake = k('KeyS', 'ArrowDown'), jump = k('Space') || e.has('Space');
    let throttle = k('KeyW', 'ArrowUp') ? 1 : 0, brakeAmt = brake ? 1 : 0;
    let held: InputState['heldTrick'] = k('KeyJ') ? 'spin' : k('KeyK') ? 'flip' : undefined;
    let trick: InputState['trick'] = e.has('KeyJ') ? 'spin' : e.has('KeyK') ? 'flip' : undefined;
    let start = e.has('Enter') || e.has('Space') || e.has('KeyW') || e.has('ArrowUp');
    let restart = e.has('KeyR');

    // touch: the pad steers; pushing it up tucks (or the speed bar), pulling down brakes
    if (Math.abs(t.x) > 0.02 || Math.abs(t.y) > 0.02 || t.jump || te.size) {
      if (!mx) mx = Math.abs(t.x) < 0.08 ? 0 : t.x;
      if (t.y > 0.45) { boost = true; my = Math.max(my, t.y); throttle = Math.max(throttle, t.y); }
      if (t.y < -0.35) { brake = true; brakeAmt = Math.max(brakeAmt, Math.min(1, -t.y * 1.3)); }
      jump ||= t.jump || te.has('jump');
      if (t.spin) held = 'spin';
      if (t.flip) held = 'flip';
      if (te.has('spin')) trick = 'spin';
      if (te.has('flip')) trick = 'flip';
      start ||= te.has('start') || te.has('jump');
    }

    const p = typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()].find(x => x && x.connected) : null;
    if (p) {
      const b = (i: number) => !!p.buttons[i]?.pressed, v = (i: number) => p.buttons[i]?.value ?? 0;
      const edge = (i: number) => b(i) && !this.padWas[i];
      let sx = p.axes[0] ?? 0, sy = p.axes[1] ?? 0;
      if (Math.hypot(sx, sy) < DEAD) { sx = 0; sy = 0; }
      if (sx || sy || p.buttons.some(x => x.pressed)) this.source = 'gamepad';
      if (!mx) mx = sx;
      if (!my) my = -sy;
      const rt = v(7), lt = v(6);
      boost ||= rt > 0.6 || b(10);
      throttle = Math.max(throttle, rt > 0.05 ? rt : 0);
      brakeAmt = Math.max(brakeAmt, lt > 0.05 ? lt : 0);
      brake ||= lt > 0.3;
      jump ||= b(0);
      if (b(2) || b(4)) held = 'spin';
      if (b(1) || b(5)) held = 'flip';
      if (edge(2) || edge(4)) trick = 'spin';
      if (edge(1) || edge(5)) trick = 'flip';
      start ||= edge(9) || edge(0);
      restart ||= edge(8);
      this.padWas = p.buttons.map(x => x.pressed);
    }
    s.move = [Math.max(-1, Math.min(1, mx)), Math.max(-1, Math.min(1, my))];
    s.boost = boost; s.brake = brake; s.jump = jump; s.throttle = throttle; s.brakeAmt = brakeAmt;
    s.heldTrick = held; s.trick = trick;
    this.start = start; this.restart = restart;
    e.clear(); te.clear();
  }
}
