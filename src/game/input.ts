// Input for Explore mode: keyboard, mouse drag to orbit, and a gamepad (standard mapping). Attached only while
// exploring, so the tour's keys (space, arrows, page up/down) still scroll the page the rest of the time.
//   keyboard: WASD / arrows move, Shift run / tuck / speed bar, S brake, Space jump, F / Enter interact,
//             Q / Tab switch activity, M map, X respawn, Esc back
//   gamepad:  left stick move, right stick orbit, RT pedal / speed bar (W and boost), LT brake, A jump, X interact,
//             Y switch, View map, Menu back, right stick click respawn; radial deadzone 0.15
import type { InputState } from './types';

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight',
  'KeyT', 'KeyY', 'KeyX', 'KeyF', 'KeyE', 'KeyQ', 'KeyM', 'KeyR', 'Escape', 'Enter', 'Tab',
]);
const DEAD = 0.15;
/** standard-mapping button indices */
const PAD = { A: 0, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

/** a radial deadzone, rescaled so the stick still reaches 1 at the rim */
function radial(x: number, y: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0];
  const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
  return [x * k, y * k];
}

export class Input {
  state: InputState = {
    move: [0, 0], boost: false, brake: false, jump: false,
    interact: false, switchActivity: false, map: false, back: false, reset: false,
    look: [0, 0], source: 'keyboard', throttle: 0, brakeAmt: 0,
  };
  private down = new Set<string>();
  private edges = new Set<string>();
  private lookAcc: [number, number] = [0, 0];
  private drag: { id: number; x: number; y: number } | null = null;
  private attached = false;
  private padWas: boolean[] = [];
  private last = 0;

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (!GAME_KEYS.has(e.code) || e.metaKey || e.ctrlKey) return;
    // a focused HUD control (or the open map, which holds the focus) keeps Tab, Enter, Space and the arrows; only Esc
    // and M (both close the map) still reach the game. The HUD blurs buttons after a mouse click, so this is keyboard only
    if (e.target instanceof Element && e.target.closest('[data-hud]') && e.code !== 'Escape' && e.code !== 'KeyM') return;
    e.preventDefault();
    if (e.repeat) return;
    this.edges.add(e.code);
    this.down.add(e.code);
    this.state.source = 'keyboard';
  };
  private onKeyUp = (e: KeyboardEvent) => { this.down.delete(e.code); };
  private waitForNeutral = false;
  reset() {
    this.down.clear(); this.edges.clear(); this.drag = null;
    this.lookAcc = [0, 0];
    this.waitForNeutral = true;
  }
  private onBlur = () => this.reset();
  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    if (e.target instanceof Element && e.target.closest('a, button, input, [data-nodrag], [data-hud]')) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  private onPointerMove = (e: PointerEvent) => {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    this.lookAcc[0] += ((e.clientX - this.drag.x) / innerWidth) * 3.2;
    this.lookAcc[1] += ((e.clientY - this.drag.y) / innerHeight) * 1.6;
    this.drag.x = e.clientX; this.drag.y = e.clientY;
  };
  private onPointerUp = (e: PointerEvent) => { if (this.drag && e.pointerId === this.drag.id) this.drag = null; };
  private onContext = (e: MouseEvent) => { if (this.attached) e.preventDefault(); };

  attach() {
    if (this.attached) return;
    this.attached = true;
    addEventListener('keydown', this.onKeyDown);
    addEventListener('keyup', this.onKeyUp);
    addEventListener('blur', this.onBlur);
    addEventListener('pointerdown', this.onPointerDown);
    addEventListener('pointermove', this.onPointerMove, { passive: true });
    addEventListener('pointerup', this.onPointerUp);
    addEventListener('pointercancel', this.onPointerUp);
    addEventListener('contextmenu', this.onContext);
    // buttons already held when entering are not presses
    this.padWas = this.pad()?.buttons.map((b) => b.pressed) ?? [];
    this.last = performance.now();
  }

  detach() {
    if (!this.attached) return;
    this.attached = false;
    removeEventListener('keydown', this.onKeyDown);
    removeEventListener('keyup', this.onKeyUp);
    removeEventListener('blur', this.onBlur);
    removeEventListener('pointerdown', this.onPointerDown);
    removeEventListener('pointermove', this.onPointerMove);
    removeEventListener('pointerup', this.onPointerUp);
    removeEventListener('pointercancel', this.onPointerUp);
    removeEventListener('contextmenu', this.onContext);
    this.reset();
  }

  private pad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    for (const p of navigator.getGamepads()) if (p && p.connected && p.mapping === 'standard') return p;
    return null;
  }

  /** Called once per frame before the game reads `state`. */
  poll() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const d = this.down, e = this.edges, s = this.state;
    const k = (...c: string[]) => c.some((x) => d.has(x));
    let mx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    let my = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
    let boost = k('ShiftLeft', 'ShiftRight'), brake = k('KeyS', 'ArrowDown'), jump = k('Space') || e.has('Space');
    let throttle = k('KeyW', 'ArrowUp') ? 1 : 0, brakeAmt = brake ? 1 : 0;
    s.rotation = [Number(k('ArrowRight')) - Number(k('ArrowLeft')), Number(k('ArrowUp')) - Number(k('ArrowDown'))];
    s.style = k('KeyE') ? 'left' : k('KeyR') ? 'right' : k('KeyT') ? 'tuck' : k('KeyY') ? 'spread' : undefined;
    s.heldTrick = s.trick = undefined;
    let interact = e.has('KeyF') || e.has('Enter'), sw = e.has('KeyQ') || e.has('Tab');
    let map = e.has('KeyM'), back = e.has('Escape'), reset = e.has('KeyX');
    let lx = this.lookAcc[0], ly = this.lookAcc[1];

    const p = this.attached ? this.pad() : null;
    if (this.waitForNeutral && p) {
      // Menu and View must still close paused surfaces while sticks are held.
      back ||= !!p.buttons[PAD.MENU]?.pressed && !this.padWas[PAD.MENU];
      map ||= !!p.buttons[PAD.VIEW]?.pressed && !this.padWas[PAD.VIEW];
      this.padWas = p.buttons.map(b => b.pressed);
    }
    if (this.waitForNeutral && (!p || (p.axes.every(a => Math.abs(a) < DEAD) && !p.buttons.some(b => b.pressed)))) {
      this.waitForNeutral = false;
    }
    if (p && !this.waitForNeutral) {
      const b = (i: number) => !!p.buttons[i]?.pressed, v = (i: number) => p.buttons[i]?.value ?? 0;
      const edge = (i: number) => b(i) && !this.padWas[i];
      const [sx, sy] = radial(p.axes[0] ?? 0, p.axes[1] ?? 0), [rx, ry] = radial(p.axes[2] ?? 0, p.axes[3] ?? 0);
      const dx = (b(PAD.RIGHT) ? 1 : 0) - (b(PAD.LEFT) ? 1 : 0), dy = (b(PAD.UP) ? 1 : 0) - (b(PAD.DOWN) ? 1 : 0);
      const rt = v(PAD.RT), lt = v(PAD.LT);
      if (sx || sy || rx || ry || p.buttons.some((x) => x.pressed)) s.source = 'gamepad';
      // the keyboard wins while keys are held; otherwise the stick (or the d-pad)
      if (!mx && !my) { mx = sx || dx; my = -sy || dy; }
      boost ||= rt > 0.35 || b(PAD.LS);
      throttle = Math.max(throttle, rt > 0.05 ? rt : 0);
      brakeAmt = Math.max(brakeAmt, lt > 0.05 ? lt : 0);
      brake ||= lt > 0.3;
      jump ||= b(PAD.A);
      if (b(PAD.LB)) s.heldTrick = 'spin';
      if (b(PAD.RB)) s.heldTrick = 'flip';
      if (edge(PAD.LB)) s.trick = 'spin';
      if (edge(PAD.RB)) s.trick = 'flip';
      interact ||= edge(PAD.X);
      sw ||= edge(PAD.Y);
      map ||= edge(PAD.VIEW);
      back ||= edge(PAD.MENU);
      reset ||= edge(PAD.RS);
      lx += rx * 2.6 * dt; ly += ry * 1.4 * dt;
      this.padWas = p.buttons.map((x) => x.pressed);
    }
    s.move = [mx, my];
    s.boost = boost; s.brake = brake; s.jump = jump;
    s.throttle = throttle; s.brakeAmt = brakeAmt;
    s.interact = interact; s.switchActivity = sw; s.map = map; s.back = back; s.reset = reset;
    s.look = [lx, ly];
    this.lookAcc = [0, 0];
    e.clear();
  }
}
