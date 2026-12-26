// The four inks and the paper. Tune here; new tones only ever come from overprinting these.
// Plates, in print order: light (sage), mid (pine), shade (slate blue), key (ink black).
// Greys are the key plate printed light; dark greens are pine or sage over slate.
export const INKS = {
  paper: '#E3E0D6', // cool stone paper
  light: '#9DB09A', // sage
  mid: '#3E6352',   // pine
  blue: '#2A4C6E',  // slate blue
  black: '#15171B', // ink
} as const;
/** the fifth ink: the one big word at each stop. On the paper it reads as #E3572E, the page's --red. */
export const WORD_INK = '#FF6337';

export type VariantKey = 'A' | 'B' | 'C';

/** Phase 1 style-frame variants. contour: minimum contour strength everywhere (it rises on the ridge anyway). */
export const VARIANTS: Record<VariantKey, { label: string; twoInk: boolean; contour: number; hatch: number }> = {
  A: { label: 'Four inks: sage, pine, slate, ink', twoInk: false, contour: 0.0, hatch: 1 },
  B: { label: 'Two inks: slate blue + pine', twoInk: true, contour: 0.0, hatch: 1 },
  C: { label: 'Four inks, Swiss-map contours', twoInk: false, contour: 0.85, hatch: 0.6 },
};
