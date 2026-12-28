const seg = (by: 'word' | 'grapheme' | 'sentence') => (typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new (Intl as any).Segmenter(undefined, { granularity: by }) : null); // eslint-disable-line @typescript-eslint/no-explicit-any

export function count(text: string) {
  const words = seg('word') && /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]/.test(text)
    ? Array.from(seg('word').segment(text) as Iterable<{ isWordLike: boolean }>).filter((s) => s.isWordLike).length // no spaces between words
    : (text.match(/\S*[\p{L}\p{N}]\S*/gu) ?? []).length;
  const chars = Array.from(text).length;
  return { words, chars, tight: Array.from(text.replace(/\s/g, '')).length, sentences: (text.match(/[^.!?…]*[\p{L}\p{N}][^.!?…]*([.!?…]+|$)/gu) ?? []).length, paragraphs: text.split(/\n\s*\n|\n/).filter((p) => p.trim()).length, minutes: words / 238 };
}

const SMALL = /^(a|an|and|as|at|but|by|for|in|nor|of|on|or|the|to|up|via|vs)$/i;
export const CLEAN: [string, (t: string) => string][] = [
  ['Tidy spaces', (t) => t.replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[\u200b\ufeff]/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()],
  ['Join broken lines', (t) => t.replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2').replace(/\s*\n\s*/g, ' ').trim()).join('\n\n')],
  ['Plain quotes', (t) => t.replace(/[“”„«»]/g, '"').replace(/[‘’‚]/g, "'").replace(/…/g, '...').replace(/\s*—\s*/g, ' - ').replace(/–/g, '-')],
  ['Remove repeated lines', (t) => { const seen = new Set<string>(); return t.split('\n').filter((l) => !l.trim() || (!seen.has(l.trim()) && seen.add(l.trim()))).join('\n'); }],
  ['Sort lines', (t) => t.split('\n').filter((l) => l.trim()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })).join('\n')],
  ['Remove emoji', (t) => t.replace(/(\p{Extended_Pictographic}|\p{Regional_Indicator})[\ufe0f\u{1f3fb}-\u{1f3ff}]?(\u200d\p{Extended_Pictographic}\ufe0f?)*/gu, '').replace(/ {2,}/g, ' ')],
  ['UPPERCASE', (t) => t.toUpperCase()],
  ['lowercase', (t) => t.toLowerCase()],
  ['Title Case', (t) => t.split('\n').map((l) => { const n = l.trim().split(/\s+/).length; let i = 0; return l.toLowerCase().replace(/\S+/g, (w) => { i++; return i > 1 && i < n && SMALL.test(w) ? w : w.replace(/\p{L}/u, (c) => c.toUpperCase()); }); }).join('\n')],
  ['Sentence case', (t) => t.toLowerCase().replace(/(^|[.!?]\s+|\n\s*)(["'(]*)(\p{L})/gu, (_, a, q, c) => a + q + c.toUpperCase()).replace(/\bi\b(?=[\s'’,.!?]|$)/g, 'I')],
];

/** Split cents by weight so that the parts always add up to the whole. */
export function share(cents: number, weights: number[]) {
  const all = weights.reduce((a, b) => a + b, 0);
  if (!all) return weights.map(() => 0);
  const exact = weights.map((w) => (cents * w) / all), out = exact.map(Math.floor);
  let left = cents - out.reduce((a, b) => a + b, 0);
  for (const i of exact.map((e, i) => [e - out[i], i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i)) if (left > 0) { out[i]++; left--; }
  return out;
}

/** A fair number below n */
export function below(n: number) {
  const top = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= top);
  return a[0] % n;
}
export function password(length: number, sets: string[]) {
  const all = sets.join('');
  const out = [...sets.map((s) => s[below(s.length)]), ...Array.from({ length: Math.max(0, length - sets.length) }, () => all[below(all.length)])];
  for (let i = out.length - 1; i > 0; i--) { const j = below(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}
