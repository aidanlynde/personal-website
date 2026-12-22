// Spins and flips, ported from the site's game. Rotation is visual only: the heading and momentum stay with the
// skis. A rotation that is not finished by touchdown is a crash.
import type { InputState } from './common';

export type Move = 'spin' | 'flip';

export class Tricks {
  private move: Move | undefined;
  private direction = 1;
  private queued?: { move: Move; reverse: boolean };
  private elapsed = 0;
  /** moves completed in this air */
  moves: Move[] = [];
  /** moves landed at the last touchdown (read once) */
  landed: Move[] = [];
  angle = 0;
  label = '';

  start(move: Move, reverse = false) {
    if (this.move) {
      if (this.elapsed > this.duration - 0.16) this.queued = { move, reverse };
      return;
    }
    this.direction = reverse ? -1 : 1;
    this.elapsed = 0;
    this.move = move;
    const name = move === 'spin' ? (reverse ? 'Right 360' : 'Left 360') : (reverse ? 'Frontflip' : 'Backflip');
    this.label = name + (this.moves.length ? ' ×' + (this.moves.length + 1) : '');
  }

  private get duration() { return this.move === 'spin' ? 0.54 : 0.68; }
  get rotating() { return !!this.move; }

  /** false: touched down mid-rotation */
  step(dt: number, grounded: boolean, input: InputState) {
    if (!grounded && !this.move && input.heldTrick) {
      this.start(input.heldTrick, input.heldTrick === 'spin' ? input.move[0] > 0.2 : input.brake);
    }
    this.landed = [];
    if (this.move) {
      const t = Math.min(1, (this.elapsed += dt) / this.duration);
      this.angle = this.direction * 2 * Math.PI * t * t * (3 - 2 * t);
      if (t >= 1 || grounded) {
        const done = this.move;
        this.move = undefined;
        this.angle = 0;
        if (t < 0.84) { this.moves = []; return false; }
        this.moves.push(done);
        const next = this.queued;
        this.queued = undefined;
        if (next && !grounded) this.start(next.move, next.reverse);
      }
    }
    if (grounded && this.moves.length) {
      this.landed = this.moves;
      this.moves = [];
    }
    return true;
  }

  get flip() { return this.move === 'flip' ? this.angle : 0; }
  get spin() { return this.move === 'spin' ? this.angle : 0; }
}
