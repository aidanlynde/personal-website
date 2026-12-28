// The one big word at each stop. The page sets it as a real heading; once the terrain is up the same lettering is drawn
// to a canvas that the print pass lays behind the mountains (shaders.ts, uWord).

export type Word = {
  lines: string[];
  /** lines when the view is taller than wide; the same as `lines` if left out */
  tall?: string[];
  /** the width of the view it fills, 0..1 */
  fill: number;
  /** the most of the view's height the whole block may take, 0..1 */
  height: number;
  /** gap above it, fraction of the view's height */
  top: number;
  align?: 'left' | 'center';
};

/** room at the side for the season's face, px */
const FACE = 70;
const LEADING = 0.84;
/** the face's cap height, so the lettering sits by its visible top rather than its line box */
const CAP = 0.8;

/** `bottom`: where the lettering ends, px */
export type Setting = { lines: string[]; size: number; left: number; top: number; leading: number; bottom: number };

const rulers = new Map<string, number>();
let pen: CanvasRenderingContext2D | null = null;
function widest(lines: string[], font: string) {
  const key = font + '\n' + lines.join('\n');
  let w = rulers.get(key);
  if (w === undefined) {
    pen ??= document.createElement('canvas').getContext('2d')!;
    pen.font = `900 100px ${font}`;
    w = Math.max(...lines.map((l) => pen!.measureText(l).width)) / 100;
    rulers.set(key, w);
  }
  return w;
}

/** Set a word in a view of w by h px. */
export function setWord(word: Word, w: number, h: number, font: string): Setting {
  const lines = (w < h * 1.1 && word.tall ? word.tall : word.lines).map((l) => l.toUpperCase());
  const em = widest(lines, font), tall = w < h * 1.1;
  const size = Math.min((tall ? 0.94 * w : Math.min(word.fill * w, w - 2 * FACE)) / em, ((tall ? 0.5 : h < 560 ? word.height * 0.72 : word.height) * h) / (CAP + LEADING * (lines.length - 1)));
  const left = word.align === 'left' ? w * 0.024 : (w - em * size) / 2;
  // upright, clear of the map credit above it; on a phone held sideways, higher up to leave room to read
  const top = tall ? Math.max(22, h * 0.03) : h * word.top * (h < 560 ? 0.5 : 1);
  return { lines, size, left, top, leading: LEADING, bottom: top + size * (CAP + LEADING * (lines.length - 1)) };
}

/** What the canvas shows now. The page writes it; the frame loop reads it. */
export const word = {
  canvas: null as HTMLCanvasElement | null,
  /** goes up when the lettering changes */
  version: 0,
  text: '',
  /** when it came on (performance.now) */
  at: 0,
  /** the stop it belongs to */
  stop: -1,
  /** how far it rises as it comes on, and how much of the view the canvas covers, fractions of the view's height */
  rise: 0,
  span: 1,
};

export function drawWord(s: Setting, w: number, h: number, font: string) {
  const c = word.canvas ?? document.createElement('canvas');
  const k = Math.min(1.5, devicePixelRatio || 1);
  // only as tall as the lettering: it is sent to the graphics card in mid-flight
  const span = Math.min(h, Math.ceil(s.bottom + 4));
  c.width = Math.round(w * k); c.height = Math.round(span * k);
  const x = c.getContext('2d')!;
  x.scale(k, k);
  x.font = `900 ${s.size}px ${font}`;
  x.textBaseline = 'alphabetic';
  s.lines.forEach((l, i) => x.fillText(l, s.left, s.top + s.size * (CAP + i * s.leading)));
  word.canvas = c;
  word.rise = (s.size * CAP * 0.55) / h;
  word.span = span / h;
  word.version++;
}

/** How much of the view's height the reading takes at this stop, for the mist it sits in, and whether the mist
 *  lies right across (1) or leaves the far side open (0). */
export const mist = { top: 0.4, wide: 0 };

/** The dashed route up the Hörnli ridge at the hut stop, bottom to top, placed on that stop's 16:9 framing. The page
 *  draws it; the frame loop tells it where the points are on screen. */
export const ROUTE = [[0.55, 0.72], [0.547, 0.64], [0.542, 0.53], [0.533, 0.43], [0.525, 0.36], [0.516, 0.3], [0.497, 0.19], [0.482, 0.1], [0.46, 0.03]] as const;
export const routeMarks = { draw: null as ((points: [number, number][]) => void) | null };
