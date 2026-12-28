'use client';
// The locked message travels in the part of a link after the #, which browsers never send to a website.
import { useEffect, useState } from 'react';
import { fromLink, lock, toLink, unlock } from '../lib/lock';
import { Copy, Field, Secret, Status, useJob } from '../ui';
import styles from '../tools.module.css';

const MOST = 5000;
export default function SecretMessage() {
  const [sent, setSent] = useState(''), [text, setText] = useState(''), [pass, setPass] = useState(''), [link, setLink] = useState(''), [read, setRead] = useState<string | null>(null), { busy, error, setError, run } = useJob();
  useEffect(() => {
    const look = () => { const m = location.hash.match(/^#m=(.+)$/); if (m) { setSent(m[1]); setRead(null); setPass(''); setError(''); } };
    look(); addEventListener('hashchange', look);
    return () => removeEventListener('hashchange', look);
  }, [setError]);
  if (sent) return (
    <>
      {read === null ? (
        <form className={styles.panel} onSubmit={(e) => { e.preventDefault(); if (pass) run('Unlocking…', async () => { setRead(new TextDecoder().decode(await unlock(fromLink(sent), pass))); }); }}>
          <p>Someone sent you a secret message. Type the password they gave you.</p>
          <Secret label="Password" value={pass} set={setPass} />
          <div className={styles.row}><button className={styles.main} disabled={!pass || !!busy}>Read it</button></div>
        </form>
      ) : <><output className={styles.note} aria-label="The message">{read}</output><div className={styles.row}><Copy text={read}>Copy the message</Copy></div></>}
      <Status busy={busy} error={error} />
      <div className={styles.row}><button type="button" onClick={() => { history.replaceState(null, '', location.pathname); setSent(''); setRead(null); setPass(''); setLink(''); setError(''); }}>Write one of your own</button></div>
    </>
  );
  return (
    <form className={styles.stack} onSubmit={(e) => { e.preventDefault(); if (text.trim() && pass) run('Locking…', async () => { setLink(`${location.origin}/tools/secret-message#m=${toLink(await lock(new TextEncoder().encode(text), pass))}`); }); }}>
      <Field label="Your message">{(id) => <textarea id={id} rows={6} maxLength={MOST} value={text} onChange={(e) => { setText(e.target.value); setLink(''); }} />}</Field>
      <Secret label="Choose a password" value={pass} set={(v) => { setPass(v); setLink(''); }} fresh />
      <div className={styles.row}><button className={link ? undefined : styles.main} disabled={!text.trim() || !pass || !!busy}>Make the link</button>{link && <Copy text={link} main>Copy the link</Copy>}</div>
      <Status busy={busy || (link ? 'Your link is ready. The message is locked inside it.' : '')} error={error} />
      {link && <output className={styles.link} aria-label="Your link">{link}</output>}
      <p className={styles.fine}>Send the link one way and the password another. The link doesn’t expire, so anyone who gets both can read the message.</p>
    </form>
  );
}
