// Files in and out. Everything here happens in the browser: no tool sends a file anywhere.

export type Made = { name: string; blob: Blob; was?: number };

export function bytes(n: number) {
  if (n < 1000) return `${n} bytes`;
  if (n < 1e6) return `${Math.round(n / 1000)} KB`;
  return `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
}
export const stem = (name: string) => name.replace(/\.[^.]+$/, '') || 'file';
export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
/** What went wrong, in words for the person using the tool. */
export class Say extends Error {}
export const why = (e: unknown, otherwise: string) => (e instanceof Say ? e.message : otherwise);

function download({ name, blob }: Made) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Save one file. A phone gets its share sheet, which can put a picture straight into Photos. */
export async function save(made: Made) {
  const file = new File([made.blob], made.name, { type: made.blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  download(made);
}

/** Save several as one zip. */
export async function saveAll(all: Made[], name: string) {
  if (all.length === 1) return save(all[0]);
  const { zipSync } = await import('fflate');
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const m of all) {
    let n = m.name;
    for (let i = 2; n in files; i++) n = `${stem(m.name)} (${i})${m.name.slice(stem(m.name).length)}`;
    files[n] = [new Uint8Array(await m.blob.arrayBuffer()), { level: 0 }];
  }
  download({ name, blob: new Blob([zipSync(files)], { type: 'application/zip' }) });
}

/** "1-3, 7" as zero-based page numbers, in the order given */
export function pagesIn(text: string, count: number): number[] {
  const out: number[] = [];
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!m) throw new Say(`“${part}” isn’t a page number. Try something like 1-3, 7.`);
    const a = +m[1], b = +(m[2] ?? m[1]);
    if (!a || !b || a > count || b > count) throw new Say(`This file has ${count} page${count === 1 ? '' : 's'}.`);
    for (let p = a; a <= b ? p <= b : p >= b; p += a <= b ? 1 : -1) out.push(p - 1);
  }
  return out;
}

/** Let the page draw between heavy steps. */
export const breathe = () => new Promise((r) => setTimeout(r));
