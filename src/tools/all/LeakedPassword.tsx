'use client';
import { useState } from 'react';
import { Say } from '../lib/files';
import { Secret, Status, useJob } from '../ui';
import styles from '../tools.module.css';

/** How often a password turns up in known leaks. Only the first 5 of its fingerprint's 40 characters are sent; the matching happens here. */
async function leaks(password: string) {
  const print = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password)))).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  let list: string;
  try {
    const r = await fetch(`https://api.pwnedpasswords.com/range/${print.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!r.ok) throw new Error(String(r.status));
    list = await r.text();
  } catch { throw new Say('I couldn’t reach the list of leaked passwords. Check your connection and try again.'); }
  const line = list.split(/\r?\n/).find((l) => l.startsWith(`${print.slice(5)}:`));
  return line ? Number(line.split(':')[1]) || 0 : 0;
}

export default function LeakedPassword() {
  const [pass, setPass] = useState(''), [count, setCount] = useState<number | null>(null), { busy, error, run } = useJob();
  return (
    <form className={styles.stack} autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (pass) run('Checking…', async () => { setCount(null); setCount(await leaks(pass)); }); }}>
      <Secret label="Password to check" value={pass} set={(v) => { setPass(v); setCount(null); }} />
      <div className={styles.row}><button className={styles.main} disabled={!pass || !!busy}>Check it</button></div>
      <Status busy={busy} error={error} />
      {count !== null && <div className={styles.panel} role="status">
        <p className={styles.big}>{count ? `Leaked ${count.toLocaleString()} time${count === 1 ? '' : 's'}` : 'Not in any known leak'}</p>
        <p>{count ? 'Stop using it anywhere. Attackers try leaked passwords first.' : 'That’s good, but it doesn’t make a short or reused password safe.'}</p>
      </div>}
      <p className={styles.fine}>Your password stays on your device. I turn it into a 40-character fingerprint and send only the first 5 to <a href="https://haveibeenpwned.com/Passwords" target="_blank" rel="noreferrer">Have I Been Pwned</a>, a trusted list of leaks. Hundreds of passwords share those 5, so nobody can tell which is yours.</p>
    </form>
  );
}
