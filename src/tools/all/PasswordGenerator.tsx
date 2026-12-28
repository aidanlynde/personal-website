'use client';
import { useEffect, useMemo, useState } from 'react';
import { password } from '../lib/text';
import { Check, Copy, Field } from '../ui';
import styles from '../tools.module.css';

export default function PasswordGenerator() {
  const [length, setLength] = useState(20), [digits, setDigits] = useState(true), [marks, setMarks] = useState(true), [clear, setClear] = useState(true), [out, setOut] = useState('');
  const sets = useMemo(() => {
    const tidy = (s: string) => (clear ? s.replace(/[Il1O0o|]/g, '') : s);
    return ['abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits && '0123456789', marks && '!@#$%&*-_=+?'].filter((s): s is string => !!s).map(tidy);
  }, [digits, marks, clear]);
  const again = () => setOut(password(length, sets));
  useEffect(() => { setOut(password(length, sets)); }, [length, sets]);
  const bits = length * Math.log2(sets.join('').length);
  return (
    <>
      <output className={styles.secret} aria-label="Your password">{out}</output>
      <div className={styles.row}><Copy text={out} main>Copy password</Copy><button type="button" onClick={again}>Make another</button></div>
      <p className={styles.fine}>{bits < 60 ? 'Weak. Make it longer.' : bits < 80 ? 'Good for most accounts.' : 'Very strong.'}</p>
      <Field label={`Length: ${length}`}>{(id) => <input id={id} type="range" min={8} max={64} value={length} onChange={(e) => setLength(+e.target.value)} />}</Field>
      <Check value={digits} set={setDigits}>Numbers</Check>
      <Check value={marks} set={setMarks}>Symbols</Check>
      <Check value={clear} set={setClear}>Leave out look-alikes, such as l, 1, O and 0</Check>
      <p className={styles.fine}>It’s made on your device and never sent or saved. Keep it in a password manager.</p>
    </>
  );
}
