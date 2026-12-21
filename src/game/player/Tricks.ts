import type { InputState } from '../types';

// Rotation is visual only. Preserve the heading and momentum used by the chase camera.
export class Tricks {
  private move: InputState['trick'];
  private direction = 1;
  private queued?: { move: NonNullable<InputState['trick']>; reverse: boolean };
  private elapsed = 0;
  private count = 0;
  landedMoves = 0;
  private feedback = 0;
  private label = '';
  angle = 0;

  start(move: NonNullable<InputState['trick']>, reverse = false) {
    if (this.move) {
      // Buffer an intentional second tap in the last 160 ms of rotation.
      if (this.elapsed > this.duration - .16) this.queued = { move, reverse };
      return;
    }
    this.direction = reverse ? -1 : 1;
    this.feedback = this.elapsed = 0;
    this.move = move;
    const name = move === 'spin' ? (reverse ? 'Right 360' : 'Left 360') : (reverse ? 'Frontflip' : 'Backflip');
    this.label = name + (this.count ? ' ×' + (this.count + 1) : '');
  }

  private get duration() { return this.move === 'spin' ? .54 : .68; }
  get rotating() { return !!this.move; }

  step(dt: number, grounded: boolean, input: InputState) {
    if (!grounded && !this.move && input.heldTrick) {
      this.start(input.heldTrick, input.heldTrick === 'spin' ? input.move[0] > .2 : input.brake);
    }
    this.landedMoves = 0;
    this.feedback = Math.max(0, this.feedback - dt);
    if (this.move) {
      const t = Math.min(1, (this.elapsed += dt) / this.duration);
      this.angle = this.direction * 2 * Math.PI * t * t * (3 - 2 * t);
      if (t >= 1 || grounded) {
        this.move = undefined;
        this.angle = 0;
        if (t < .84) { this.count = 0; return false; }
        this.count++;
        const next = this.queued;
        this.queued = undefined;
        if (next && !grounded) this.start(next.move, next.reverse);
      }
    }
    if (grounded && this.count) {
      this.landedMoves = this.count;
      this.feedback = 1.4;
      this.count = 0;
    }
    return true;
  }

  get flip() { return this.move === 'flip' ? this.angle : 0; }
  get spin() { return this.move === 'spin' ? this.angle : 0; }
  get message() {
    if (this.feedback) return 'Landed · ' + this.label;
    return this.move || this.count ? this.label : '360 / Backflip';
  }
  get landed() { return this.feedback > 0; }
}
