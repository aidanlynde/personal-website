'use client';
import { useEffect, useState } from 'react';
import { save } from '../lib/files';
import { Field, Pick } from '../ui';
import styles from '../tools.module.css';

type Kind = 'link' | 'wifi' | 'contact' | 'text';
/** Wi-Fi codes put a backslash before the characters they use themselves */
const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
const card = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

export default function QrCode() {
  const [kind, setKind] = useState<Kind>('link'), [v, setV] = useState<Record<string, string>>({ link: '', safe: 'WPA' }), [ink, setInk] = useState('#15171b'), [svg, setSvg] = useState(''), [error, setError] = useState('');
  const set = (k: string) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }));
  const get = (k: string) => (v[k] ?? '').trim();
  const link = get('link'), data = {
    link: link && (/^[a-z][a-z0-9+.-]*:/i.test(link) && !/^[^/]+:\d/.test(link) ? link : `https://${link}`),
    wifi: get('net') && `WIFI:T:${v.safe};S:${esc(v.net)};${v.safe === 'nopass' ? '' : `P:${esc(v.pass ?? '')};`};`,
    contact: get('name') && ['BEGIN:VCARD', 'VERSION:3.0', `N:${card(get('name').split(' ').slice(-1)[0])};${card(get('name').split(' ').slice(0, -1).join(' '))};;;`, `FN:${card(get('name'))}`, get('org') && `ORG:${card(get('org'))}`, get('tel') && `TEL:${get('tel')}`, get('mail') && `EMAIL:${get('mail')}`, get('web') && `URL:${get('web')}`, 'END:VCARD'].filter(Boolean).join('\r\n'),
    text: v.text ?? '',
  }[kind];
  const options = { margin: 4, errorCorrectionLevel: 'M' as const, color: { dark: ink, light: '#ffffff' } };
  useEffect(() => {
    let live = true;
    if (!data) { setSvg(''); setError(''); return; }
    import('qrcode').then(({ default: qr }) => qr.toString(data, { ...options, type: 'svg' })).then((s) => { if (live) { setSvg(s); setError(''); } }).catch(() => { if (live) { setSvg(''); setError('That’s too much for one code. Try something shorter.'); } });
    return () => { live = false; };
  }, [data, ink]); // eslint-disable-line react-hooks/exhaustive-deps
  const png = async () => {
    const { default: qr } = await import('qrcode'), c = document.createElement('canvas');
    await qr.toCanvas(c, data, { ...options, width: 1600 });
    c.toBlob((b) => b && save({ name: `qr-${kind}.png`, blob: b }));
  };
  const text = (k: string, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Field label={label}>{(id) => <input id={id} value={v[k] ?? ''} onChange={set(k)} autoComplete="off" {...more} />}</Field>;
  return (
    <div className={styles.two}>
      <div>
        <Pick label="What’s it for?" of={[['link', 'Link'], ['wifi', 'Wi-Fi'], ['contact', 'Contact'], ['text', 'Text']] as const} value={kind} set={setKind} />
        {kind === 'link' && text('link', 'Web address', { type: 'url', inputMode: 'url', placeholder: 'example.com' })}
        {kind === 'wifi' && <>{text('net', 'Network name')}<Pick label="Security" of={[['WPA', 'Password'], ['nopass', 'Open']] as const} value={v.safe as 'WPA'} set={(s: string) => setV({ ...v, safe: s })} />{v.safe !== 'nopass' && text('pass', 'Password')}</>}
        {kind === 'contact' && <>{text('name', 'Name')}{text('org', 'Company')}{text('tel', 'Phone', { type: 'tel' })}{text('mail', 'Email', { type: 'email' })}{text('web', 'Website', { type: 'url' })}</>}
        {kind === 'text' && <Field label="Text">{(id) => <textarea id={id} rows={4} value={v.text ?? ''} onChange={set('text')} />}</Field>}
        <Field label="Color">{(id) => <input id={id} type="color" value={ink} onChange={(e) => setInk(e.target.value)} />}</Field>
        {light(ink) > 0.3 && <p className={styles.error}>That color may be too light for phones to scan.</p>}
        {error && <p role="status" className={styles.error}>{error}</p>}
      </div>
      <div>
        <div className={styles.qr} data-empty={!svg} role="img" aria-label={svg ? 'Your QR code' : 'Your code will show here'} dangerouslySetInnerHTML={{ __html: svg }} />
        <div className={styles.row}>
          <button type="button" className={styles.main} disabled={!svg} onClick={png}>Save PNG</button>
          <button type="button" disabled={!svg} onClick={() => save({ name: `qr-${kind}.svg`, blob: new Blob([svg], { type: 'image/svg+xml' }) })}>Save SVG for print</button>
        </div>
        <p className={styles.fine}>It holds the {kind === 'link' ? 'link' : 'details'} itself, so it never expires and nobody counts the scans.</p>
      </div>
    </div>
  );
}
