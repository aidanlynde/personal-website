'use client';
import { useState } from 'react';
import { share } from '../lib/text';
import { Copy, Field, Pick } from '../ui';
import styles from '../tools.module.css';

type Dish = { id: number; what: string; cost: string; by: number[] };
const cents = (s: string) => { const n = parseFloat(s.replace(/[^\d.]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
const money = (c: number) => (c / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let ids = 10;

/** What each person owes: their dishes, with tax and tip in proportion. Rounded once, at the end, so equal shares differ by a cent at most. */
export function split(people: number[], dishes: Dish[], tax: number, tip: number) {
  const mine = people.map(() => 0);
  for (const d of dishes) { const by = d.by.filter((p) => people.includes(p)), who = by.length ? by : people; who.forEach((p) => { mine[people.indexOf(p)] += cents(d.cost) / who.length; }); }
  return share(dishes.reduce((a, d) => a + cents(d.cost), 0) + tax + tip, mine);
}

export default function SplitBill() {
  const [people, setPeople] = useState([{ id: 1, name: '' }, { id: 2, name: '' }]), [dishes, setDishes] = useState<Dish[]>([{ id: 3, what: '', cost: '', by: [] }]);
  const [tax, setTax] = useState(''), [rate, setRate] = useState(20), [own, setOwn] = useState('');
  const name = (i: number) => people[i].name.trim() || `Person ${i + 1}`;
  const food = dishes.reduce((a, d) => a + cents(d.cost), 0), tip = rate < 0 ? cents(own) : Math.round((food * rate) / 100), owed = split(people.map((p) => p.id), dishes, cents(tax), tip);
  const dish = (id: number, by: Partial<Dish>) => setDishes(dishes.map((d) => (d.id === id ? { ...d, ...by } : d)));
  const total = food ? food + cents(tax) + tip : 0;
  return (
    <>
      <fieldset className={styles.pick}><legend>Who’s paying?</legend>
        <div className={styles.people}>
          {people.map((p, i) => <span key={p.id}><input aria-label={`Name of person ${i + 1}`} placeholder={`Person ${i + 1}`} value={p.name} onChange={(e) => setPeople(people.map((o) => (o === p ? { ...o, name: e.target.value } : o)))} />{people.length > 2 && <button type="button" aria-label={`Remove ${name(i)}`} onClick={() => setPeople(people.filter((o) => o !== p))}>×</button>}</span>)}
          <button type="button" onClick={() => setPeople([...people, { id: ++ids, name: '' }])}>Add a person</button>
        </div>
      </fieldset>
      <fieldset className={styles.pick}><legend>What did you have? Nobody picked means everyone shares it.</legend>
        <ul className={styles.dishes}>
          {dishes.map((d, k) => (
            <li key={d.id}>
              <input aria-label={`Dish ${k + 1}`} placeholder="Pizza" value={d.what} onChange={(e) => dish(d.id, { what: e.target.value })} />
              <input aria-label={`Cost of dish ${k + 1}`} placeholder="0.00" inputMode="decimal" value={d.cost} onChange={(e) => dish(d.id, { cost: e.target.value })} />
              <button type="button" aria-label={`Remove dish ${k + 1}`} disabled={dishes.length === 1} onClick={() => setDishes(dishes.filter((o) => o !== d))}>×</button>
              <span>{people.map((p, i) => <button key={p.id} type="button" aria-pressed={d.by.includes(p.id)} onClick={() => dish(d.id, { by: d.by.includes(p.id) ? d.by.filter((b) => b !== p.id) : [...d.by, p.id] })}>{name(i)}</button>)}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setDishes([...dishes, { id: ++ids, what: '', cost: '', by: [] }])}>Add a dish</button>
      </fieldset>
      <div className={styles.cols}>
        <Field label="Tax on the bill">{(id) => <input id={id} inputMode="decimal" placeholder="0.00" value={tax} onChange={(e) => setTax(e.target.value)} />}</Field>
        <Pick label="Tip" of={[[0, 'None'], [15, '15%'], [18, '18%'], [20, '20%'], [25, '25%'], [-1, 'Other']] as const} value={rate} set={setRate} />
        {rate < 0 && <Field label="Tip amount">{(id) => <input id={id} inputMode="decimal" placeholder="0.00" value={own} onChange={(e) => setOwn(e.target.value)} />}</Field>}
      </div>
      <dl className={styles.owed} aria-live="polite">
        {people.map((p, i) => <div key={p.id}><dt>{name(i)}</dt><dd>{money(food ? owed[i] : 0)}</dd></div>)}
        <div><dt>Total</dt><dd>{money(total)}</dd></div>
      </dl>
      <div className={styles.row}><Copy main text={food ? [...people.map((_, i) => `${name(i)}: ${money(owed[i])}`), `Total: ${money(total)}`].join('\n') : ''}>Copy for the group chat</Copy></div>
    </>
  );
}
