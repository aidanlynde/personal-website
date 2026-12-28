'use client';
import { useState } from 'react';
import { save, Say, stem } from '../lib/files';
import { Drop, Secret, Status, useJob } from '../ui';
import styles from '../tools.module.css';

/** the usual pdf-lib can't do passwords; this version of it can, and only this tool needs it */
const lib = () => import('@cantoo/pdf-lib');
export default function LockPdf() {
  const [file, setFile] = useState<File | null>(null), [open, setOpen] = useState(false), [pass, setPass] = useState(''), [done, setDone] = useState(''), { busy, error, run } = useJob();
  const load = ([f]: File[]) => run('Opening…', async () => {
    const { PDFDocument } = await lib();
    try { const doc = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false }); if (!doc.isEncrypted && !doc.getPageCount()) throw new Error('empty'); setOpen(doc.isEncrypted); } catch { throw new Say(`I couldn’t open ${f.name}. It may be damaged, or not a PDF.`); }
    setFile(f); setPass(''); setDone('');
  });
  const go = () => run(open ? 'Unlocking…' : 'Locking…', async () => {
    setDone('');
    const { PDFDocument } = await lib(), data = await file!.arrayBuffer();
    let doc: Awaited<ReturnType<typeof PDFDocument.load>>;
    if (open) {
      try { doc = await PDFDocument.load(data, { password: pass, updateMetadata: false }); } catch { throw new Say(pass ? 'That password doesn’t open it.' : 'It needs its password.'); }
      // into a new file, which has no lock
      const out = await PDFDocument.create(); (await out.copyPages(doc, doc.getPageIndices())).forEach((p) => out.addPage(p));
      await save({ name: `${stem(file!.name)}-unlocked.pdf`, blob: new Blob([await out.save()], { type: 'application/pdf' }) });
      setDone('Unlocked and saved.'); return;
    }
    doc = await PDFDocument.load(data, { updateMetadata: false });
    // whoever can open it can use it like any other PDF
    doc.encrypt({ userPassword: pass, ownerPassword: pass, permissions: { printing: 'highResolution', modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } });
    await save({ name: `${stem(file!.name)}-locked.pdf`, blob: new Blob([await doc.save()], { type: 'application/pdf' }) });
    setDone('Locked and saved. Any PDF app will ask for the password.');
  });
  return (
    <>
      <Drop accept=".pdf,application/pdf" onFiles={load}>{file ? 'Choose another PDF' : 'Choose a PDF to lock or unlock'}</Drop>
      {file && (
        <form className={styles.panel} onSubmit={(e) => { e.preventDefault(); go(); }}>
          <p><strong>{file.name}</strong>{open && ' is locked.'}</p>
          <Secret label={open ? 'Its password' : 'Choose a password'} value={pass} set={setPass} fresh={!open} />
          {open && <p className={styles.fine}>If it opens without a password but won’t let you print or edit, leave this empty.</p>}
          <div className={styles.row}><button className={styles.main} disabled={(!pass && !open) || !!busy}>{open ? 'Unlock it' : 'Lock it'}</button></div>
        </form>
      )}
      <Status busy={busy || done} error={error} />
      <p className={styles.fine}>Send the password another way, such as a text, not in the same email. If you forget it, nobody can get it back.</p>
    </>
  );
}
