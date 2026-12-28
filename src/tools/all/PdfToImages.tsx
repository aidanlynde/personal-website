'use client';
import { useState } from 'react';
import { stem, type Made } from '../lib/files';
import { EXT, free, toBlob } from '../lib/images';
import { paint, show } from '../lib/pdf';
import { Drop, Pick, Results, Status, useJob } from '../ui';

export default function PdfToImages() {
  const [type, setType] = useState<'image/jpeg' | 'image/png'>('image/jpeg'), [dpi, setDpi] = useState(150), [files, setFiles] = useState<File[]>([]), [made, setMade] = useState<Made[]>([]);
  const { busy, error, run } = useJob();
  const go = (list: File[], t = type, d = dpi) => run('Opening…', async (say) => {
    setFiles(list); setMade([]);
    for (const f of list) {
      const doc = await show(f);
      for (let n = 1; n <= doc.numPages; n++) {
        say(`${f.name}, page ${n} of ${doc.numPages}`);
        const { canvas: c } = await paint(doc, n, { dpi: d }), blob = await toBlob(c, t, 0.9);
        free(c);
        setMade((m) => [...m, { name: `${stem(f.name)}${doc.numPages > 1 ? `-${String(n).padStart(String(doc.numPages).length, '0')}` : ''}.${EXT[t]}`, blob }]);
      }
      await doc.destroy();
    }
  });
  return (
    <>
      <Pick label="Format" of={[['image/jpeg', 'JPG'], ['image/png', 'PNG']] as const} value={type} set={(v) => { setType(v); if (files.length && !busy) go(files, v); }} />
      <Pick label="Sharpness" of={[[96, 'Screen'], [150, 'Sharp'], [300, 'Print']] as const} value={dpi} set={(v) => { setDpi(v); if (files.length && !busy) go(files, type, v); }} />
      <Drop accept=".pdf,application/pdf" many onFiles={(f) => go(f)}>{files.length ? 'Choose another PDF' : 'Choose a PDF'}</Drop>
      <Status busy={busy} error={error} />
      <Results of={made} zip={`${stem(files[0]?.name ?? 'pages')}-images.zip`} />
    </>
  );
}
