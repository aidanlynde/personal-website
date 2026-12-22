import type { AvatarPose, InputState } from '../types';

const SKI_GRABS = ['Mute', 'Safety', 'Tail grab'] as const;
const BIKE_GRABS = ['Seat grab', 'Tire grab'] as const;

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
  cork = 0;
  style?: InputState['style'];
  private manual = false;
  grab?: AvatarPose['grab'];
  grabWeight = 0;
  private lastGrab?: AvatarPose['grab'];
  private grabTime = 0;
  private grabbed?: AvatarPose['grab'];
  private completed = '';
  private heldX = 0;
  private heldY = 0;

  startGrab(bike: boolean) {
    const choices: readonly NonNullable<AvatarPose['grab']>[] = bike ? BIKE_GRABS : SKI_GRABS;
    const available = choices.filter(g => g !== this.lastGrab);
    this.grab = this.lastGrab = available[Math.floor(Math.random() * available.length)];
    this.grabTime = this.feedback = 0;
  }

  private updateGrab(dt: number, grounded: boolean, held: boolean, remaining: number) {
    if (!this.grab) return;
    this.grabTime += dt;
    // A tap holds long enough to read. A held grab opens up just before touchdown.
    const release = held ? 1 : (.53 - this.grabTime) / .16;
    const t = grounded ? 0 : Math.max(0, Math.min(1, this.grabTime/.13, release, (remaining-.035)/.17));
    this.grabWeight = t*t*(3-2*t);
    if (this.grabWeight > .65) this.grabbed = this.grab;
    if (!t) this.grab = undefined;
  }

  start(move: NonNullable<InputState['trick']>, reverse = false) {
    if (this.manual) return;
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

  step(dt: number, grounded: boolean, input: InputState, remaining = Infinity) {
    this.updateGrab(dt, grounded, input.jump, remaining);
    // Ignore arrows carried over from ground steering until released.
    let [x, y] = input.rotation ?? [0, 0];
    if (grounded) { this.heldX = x; this.heldY = y; }
    if (x === this.heldX) x = 0; else this.heldX = 0;
    if (y === this.heldY) y = 0; else this.heldY = 0;
    this.style = grounded || remaining < .12 ? undefined : input.style;
    const driving = !grounded && remaining > .18 && !!(x || y);
    if (driving && (!this.move || (this.manual && !this.cork && x && y && this.elapsed < .09))) {
      this.manual = true;
      this.feedback = 0;
      this.move = x ? 'spin' : 'flip';
      this.direction = -(x || y);
      this.cork = x && y ? x * y * 1.3 : 0;
      this.label = this.cork ? (y < 0 ? 'Rodeo 360' : 'Cork 360') : x ? (x > 0 ? 'Right 360' : 'Left 360') : y > 0 ? 'Frontflip' : 'Backflip';
    }
    if (!grounded && !this.move && input.heldTrick) {
      this.start(input.heldTrick, input.heldTrick === 'spin' ? input.move[0] > .2 : input.brake);
    }
    this.landedMoves = 0;
    this.feedback = Math.max(0, this.feedback - dt);
    if (this.manual) {
      // A full turn is one unit. Release early to unwind, or commit past
      // one third and spot the landing. Counter-steering backs out a turn.
      const axis = this.move === 'spin' ? x : y;
      const rate = (this.style === 'tuck' ? 1.25 : this.style === 'spread' ? .82 : 1) /
        (this.cork ? .73 : this.duration);
      if (!grounded) this.elapsed += dt * (driving && axis ? -axis*this.direction*rate : this.elapsed < .34 ? -2.6 : 2.6);
      this.angle = this.direction * Math.PI * 2 * this.elapsed;
      if (grounded || this.elapsed >= 1 || this.elapsed <= 0) {
        const t = this.elapsed;
        this.move = undefined;
        this.manual = false;
        this.cork = this.angle = this.elapsed = 0;
        if (t > .19 && t < .79) { this.count = 0; return false; }
        if (t >= .79) {
          this.count++;
          this.completed = this.label + (this.count > 1 ? ' ×' + this.count : '');
        }
        this.label = this.completed;
      }
    } else if (this.move) {
      const t = Math.min(1, (this.elapsed += dt) / this.duration);
      this.angle = this.direction * 2 * Math.PI * t * t * (3 - 2 * t);
      if (t >= 1 || grounded) {
        this.move = undefined;
        this.angle = 0;
        if (t > .14 && t < .79) { this.count = 0; return false; }
        if (t >= .79) { this.count++; this.completed = this.label; }
        else this.label = this.completed;
        const next = this.queued;
        this.queued = undefined;
        if (next && !grounded) this.start(next.move, next.reverse);
      }
    }
    if (grounded && this.grabbed) {
      this.label = this.count ? this.label + ' + ' + this.grabbed : this.grabbed;
      this.count++;
      this.grabbed = undefined;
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
    const title = this.move || this.count ? this.label : '';
    const style = this.style === 'left' ? 'Left tweak' : this.style === 'right' ? 'Right tweak' :
      this.style === 'tuck' ? 'Tuck' : this.style === 'spread' ? 'Spread' : '';
    return [title, this.grab, style].filter(Boolean).join(' · ') || 'Rotate · Space to grab';
  }
  get landed() { return this.feedback > 0; }
}
