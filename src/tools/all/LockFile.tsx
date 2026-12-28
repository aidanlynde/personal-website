'use client';
import { useState } from 'react';
import { save, Say } from '../lib/files';
import { isLocked, lockFile, unlockFile } from '../lib/lock';
import { Drop, Secret, Status, useJob } from '../ui';
import styles from '../tools.module.css';

export default function LockFile() {
  const [file, setFile] = useState<File | null>(null), [open, setOpen] = useState(false), [pass, setPass] = useState(''), [done, setDone] = useState(''), { busy, error, run } = useJob();
  const load = ([f]: File[]) => run('Reading…', async () => {
    if (f.size > 1e9) throw new Say('That’s over 1 GB, which is more than a browser can lock in one go.');
    setOpen(isLocked(new Uint8Array(await f.slice(0, 100).arrayBuffer()))); setFile(f); setPass(''); setDone('');
  });
  const go = () => run(open ? 'Unlocking…' : 'Locking…', async () => {
    setDone('');
    if (open) { await save(await unlockFile(file!, pass)); setDone('Unlocked and saved.'); return; }
    const data = await lockFile(file!, pass);
    await save({ name: 'private.locked', blob: new Blob([data], { type: 'application/octet-stream' }) });
    setDone('Locked and saved. To open it, bring it back to this page.');
  });
  return (
    <>
      <Drop accept="" onFiles={load}>{file ? 'Choose another file' : 'Choose a file to lock or unlock'}</Drop>
      {file && (
        <form className={styles.panel} onSubmit={(e) => { e.preventDefault(); if (pass) go(); }}>
          <p><strong>{file.name}</strong></p>
          <Secret label={open ? 'Its password' : 'Choose a password'} value={pass} set={setPass} fresh={!open} />
          <div className={styles.row}><button className={styles.main} disabled={!pass || !!busy}>{open ? 'Unlock it' : 'Lock it'}</button></div>
        </form>
      )}
      <Status busy={busy || done} error={error} />
      <p className={styles.fine}>Locked with AES-256. The file’s name is hidden too. If you forget the password nobody can open it, including me, so keep the original until you’ve tried unlocking the copy.</p>
    </>
  );
}
