import { LINES, type Lip } from './jumps';
import type { Season } from './types';

export function bestLine(name: string, season: Season) {
  try { return Number(localStorage.getItem('journey-line:' + season + ':' + name)) || 0; }
  catch { return 0; }
}

/** Free-roam challenge. Credit a jump once per drop, even if recovery sends you uphill. */
export class Freestyle {
  private landed = new Set<Lip>();
  private points = 0;
  private best: number;
  readonly line: typeof LINES[number];

  constructor(line: typeof LINES[number], readonly season: Season) {
    this.line = line;
    this.best = bestLine(line.name, season);
  }

  land(lip: Lip, moves: number) {
    if (this.landed.has(lip) || !this.line.jumps.includes(lip)) return;
    this.landed.add(lip);
    this.points += (lip.pop >= 7.5 ? 150 : 100) + 100 * moves * moves;
    if (this.points > this.best) {
      this.best = this.points;
      try { localStorage.setItem('journey-line:' + this.season + ':' + this.line.name, String(this.best)); }
      catch { /* Private storage can be disabled. Keep the score for this drop. */ }
    }
  }

  summary() {
    return { name: this.line.name, points: this.points, best: this.best, hits: this.landed.size };
  }
}
