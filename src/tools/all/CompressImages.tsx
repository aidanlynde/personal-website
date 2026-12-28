'use client';
import { useState } from 'react';
import { breathe, Say, stem, why, type Made } from '../lib/files';
import { draw, EXT, fit, free, IMAGES, readPic, toBlob } from '../lib/images';
import { Drop, Pick, Results, Status, useJob } from '../ui';

const LIMITS = [[0, 'Just smaller'], [100, '100 KB'], [500, '500 KB'], [1000, '1 MB'], [2000, '2 MB'], [5000, '5 MB']] as const;
const SIDES = [[0, 'Keep it'], [3000, '3000 px'], [1920, '1920 px'], [1200, '1200 px'], [600, '600 px']] as const;

export default function CompressImages() {
  const [limit, setLimit] = useState(0), [side, setSide] = useState(0), [files, setFiles] = useState<File[]>([]), [made, setMade] = useState<Made[]>([]);
  const { busy, error, run } = useJob();
  const go = (list: File[], kb = limit, px = side) => run('Reading…', async (say) => {
    setFiles(list); setMade([]);
    const wrong: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      say(`Shrinking ${i + 1} of ${list.length}`); await breathe();
      try {
        const pic = await readPic(f), type = f.type === 'image/webp' ? 'image/webp' : 'image/jpeg', most = px || Infinity;
        let blob: Blob, ext = EXT[type];
        // a small picture that already fits goes back as it came
        if (kb && f.size <= kb * 1000 && Math.max(pic.w, pic.h) <= most && /jpeg|png|webp/.test(f.type)) { blob = f; ext = f.name.split('.').pop()!; }
        else if (kb) blob = await fit(pic, type, kb * 1000, most);
        else { const c = draw(pic, most, type === 'image/jpeg'); blob = await toBlob(c, type, 0.72); free(c); }
        pic.close();
        if (blob.size > f.size && !px) { wrong.push(`${f.name} is already as small as I can get it.`); continue; }
        const out = { name: `${stem(f.name)}-small.${ext}`, blob, was: f.size };
        setMade((m) => [...m, out]);
      } catch (e) { wrong.push(why(e, `I couldn’t shrink ${f.name}.`)); }
    }
    if (wrong.length) throw new Say(wrong.join(' '));
  });
  const again = (kb: number, px: number) => { if (files.length && !busy) go(files, kb, px); };
  return (
    <>
      <Pick label="Make each one fit under" of={LIMITS} value={limit} set={(v) => { setLimit(v); again(v, side); }} />
      <Pick label="Longest side" of={SIDES} value={side} set={(v) => { setSide(v); again(limit, v); }} />
      <Drop accept={IMAGES} many onFiles={(f) => go(f)}>{files.length ? 'Choose other pictures' : 'Choose pictures'}</Drop>
      <Status busy={busy} error={error} />
      <Results of={made} zip="small-pictures.zip" />
    </>
  );
}
