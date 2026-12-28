'use client';
import { useMemo, useState } from 'react';
import { look } from '../lib/link';
import { Copy, Field } from '../ui';
import styles from '../tools.module.css';

export default function CheckLink() {
  const [text, setText] = useState(''), seen = useMemo(() => look(text), [text]);
  return (
    <>
      <Field label="Paste the link" hint="Hold or right-click a link to copy it without opening it.">{(id) => <textarea id={id} rows={3} value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />}</Field>
      {text.trim() && !seen && <p role="status">That doesn’t look like a link.</p>}
      {seen && (
        <div className={styles.panel} aria-live="polite">
          <p>It goes to</p>
          <p className={styles.big} style={{ overflowWrap: 'anywhere' }}>{seen.site}</p>
          {(seen.bad.length > 0 || seen.odd.length > 0) && <ul className={styles.finds}>{seen.bad.map((b) => <li key={b} data-bad="true">{b}</li>)}{seen.odd.map((o) => <li key={o}>{o}</li>)}</ul>}
          <p className={styles.fine}>{seen.bad.length ? 'I wouldn’t open this one.' : `${seen.odd.length ? '' : 'Nothing looks odd about the address. '}That doesn’t prove the site is honest. Is ${seen.site} the site you expected?`}</p>
        </div>
      )}
      {seen && seen.dropped > 0 && !seen.bad.length && <><p>It also carries {seen.dropped} tag{seen.dropped > 1 ? 's' : ''} that track you. Here it is without {seen.dropped > 1 ? 'them' : 'it'}:</p><output className={styles.link}>{seen.clean}</output><div className={styles.row}><Copy text={seen.clean} main>Copy the clean link</Copy></div></>}
    </>
  );
}
