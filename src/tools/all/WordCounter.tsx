'use client';
import { useMemo, useState } from 'react';
import { CLEAN, count } from '../lib/text';
import { Copy, Field } from '../ui';
import styles from '../tools.module.css';

export default function WordCounter() {
  const [text, setText] = useState(''), [undo, setUndo] = useState<string[]>([]), n = useMemo(() => count(text), [text]);
  const mins = Math.floor(n.minutes), read = !n.words ? '0 min' : n.minutes < 1 ? `${Math.max(1, Math.round(n.minutes * 60))} sec` : `${mins} min${Math.round((n.minutes - mins) * 60) >= 30 ? ' 30 sec' : ''}`;
  return (
    <>
      <dl className={styles.counts}>
        {([['Words', n.words], ['Characters', n.chars], ['Without spaces', n.tight], ['Sentences', n.sentences], ['Paragraphs', n.paragraphs], ['To read', read]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === 'number' ? v.toLocaleString() : v}</dd></div>)}
      </dl>
      <Field label="Your text">{(id) => <textarea id={id} rows={10} value={text} placeholder="Type or paste here" onChange={(e) => { setText(e.target.value); }} />}</Field>
      <div className={styles.row}>
        <Copy text={text} main>Copy text</Copy>
        <button type="button" disabled={!undo.length} onClick={() => { setText(undo[undo.length - 1]); setUndo(undo.slice(0, -1)); }}>Undo</button>
      </div>
      <fieldset className={styles.pick}><legend>Clean it up</legend><div className={styles.row}>
        {CLEAN.map(([name, f]) => <button key={name} type="button" disabled={!text} onClick={() => { const next = f(text); if (next !== text) { setUndo((u) => [...u.slice(-20), text]); setText(next); } }}>{name}</button>)}
      </div></fieldset>
    </>
  );
}
