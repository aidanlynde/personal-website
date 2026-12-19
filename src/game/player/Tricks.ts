import type { InputState } from '../types';

// Rotation is visual only. Preserve the heading and momentum used by the chase camera.
export class Tricks {
  private move: InputState['trick'];
  private elapsed = 0;
  private count = 0;
  landedMoves = 0;
  private feedback = 0;
  private label = '';
  angle = 0;

  start(move: NonNullable<InputState['trick']>) {
    if (this.move) return;
    this.feedback = this.elapsed = 0;
    this.move = move;
    this.label = (move === 'spin' ? '360' : 'Backflip') + (this.count ? ' ×' + (this.count + 1) : '');
  }

  step(dt: number, grounded: boolean) {
    this.landedMoves = 0;
    this.feedback = Math.max(0, this.feedback - dt);
    if (this.move) {
      const t = Math.min(1, (this.elapsed += dt) / (this.move === 'spin' ? .54 : .68));
      this.angle = 2 * Math.PI * t * t * (3 - 2 * t);
      if (t >= 1 || grounded) {
        this.move = undefined;
        this.angle = 0;
        if (t < .84) { this.count = 0; return false; }
        this.count++;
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
