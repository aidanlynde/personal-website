'use client';
import { useState } from 'react';
import { breathe, Say, stem, why, type Made } from '../lib/files';
import { draw, EXT, free, IMAGES, readPic, toBlob, type Kind } from '../lib/images';
import { Drop, Pick, Results, Status, useJob } from '../ui';

export default function ConvertImages() {
  const [to, setTo] = useState<Kind>('image/jpeg'), [files, setFiles] = useState<File[]>([]), [made, setMade] = useState<Made[]>([]);
  const { busy, error, run } = useJob();
  const go = (list: File[], type = to) => run('Reading…', async (say) => {
    setFiles(list); setMade([]);
    const wrong: string[] = [];
    for (let i = 0; i < list.length; i++) {
      say(`Converting ${i + 1} of ${list.length}`); await breathe();
      try {
        const pic = await readPic(list[i]), c = draw(pic, Infinity, type === 'image/jpeg');
        pic.close();
        const blob = await toBlob(c, type, 0.92);
        free(c);
        setMade((m) => [...m, { name: `${stem(list[i].name)}.${EXT[type]}`, blob }]);
      } catch (e) { wrong.push(why(e, `I couldn’t convert ${list[i].name}.`)); }
    }
    if (wrong.length) throw new Say(Array.from(new Set(wrong)).join(' '));
  });
  return (
    <>
      <Pick label="Turn them into" of={[['image/jpeg', 'JPG'], ['image/png', 'PNG'], ['image/webp', 'WebP']] as const} value={to} set={(v) => { setTo(v); if (files.length && !busy) go(files, v); }} />
      <Drop accept={IMAGES} many onFiles={(f) => go(f)}>{files.length ? 'Choose other pictures' : 'Choose HEIC or any other pictures'}</Drop>
      <Status busy={busy} error={error} />
      <Results of={made} zip="converted.zip" />
    </>
  );
}
