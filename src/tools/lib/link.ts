// What an address really says. Only the address is looked at; nothing is opened.
import { parse } from 'tldts';

const BRANDS: Record<string, string[]> = {
  paypal: ['paypal.com', 'paypal.me'], apple: ['apple.com'], icloud: ['icloud.com'], google: ['google.com'], gmail: ['gmail.com', 'google.com'], microsoft: ['microsoft.com'], office365: ['office.com'], outlook: ['outlook.com', 'live.com'], amazon: ['amazon.com'], netflix: ['netflix.com'],
  facebook: ['facebook.com'], instagram: ['instagram.com'], whatsapp: ['whatsapp.com'], telegram: ['telegram.org'], linkedin: ['linkedin.com'], tiktok: ['tiktok.com'], coinbase: ['coinbase.com'], binance: ['binance.com'], metamask: ['metamask.io'], chase: ['chase.com'], wellsfargo: ['wellsfargo.com'], bankofamerica: ['bankofamerica.com'],
  citibank: ['citi.com', 'citibank.com'], venmo: ['venmo.com'], cashapp: ['cash.app'], zelle: ['zellepay.com'], stripe: ['stripe.com'], usps: ['usps.com'], ups: ['ups.com'], fedex: ['fedex.com'], dhl: ['dhl.com'], irs: ['irs.gov'], ebay: ['ebay.com'], walmart: ['walmart.com'], steam: ['steampowered.com', 'steamcommunity.com'], roblox: ['roblox.com'], dropbox: ['dropbox.com'], docusign: ['docusign.com', 'docusign.net'], adobe: ['adobe.com'],
};
const SHORT = ['bit.ly', 't.co', 'tinyurl.com', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly', 'rb.gy', 'shorturl.at', 't.ly', 'lnkd.in', 'tiny.cc', 's.id', 'qrco.de', 'bit.do', 'v.gd'];
const TRACK = /^(utm_.*|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|igshid|igsh|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|oly_anon_id|oly_enc_id|vero_id|ref_src|ref_url|si|s_cid|trk|trkCampaign|spm|cmpid)$/i;
const plain = (s: string) => s.replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/0/g, 'o').replace(/[1!|]/g, 'l').replace(/3/g, 'e').replace(/5/g, 's').replace(/4/g, 'a').replace(/i/g, 'l');

export type Look = { site: string; host: string; bad: string[]; odd: string[]; clean: string; dropped: number };
export function look(input: string): Look | null {
  const raw = input.trim().replace(/^[<("'“]+|[>)"'”]+$/g, '').replace(/^hxxp/i, 'http').replace(/\[\.\]/g, '.');
  if (!raw || /\s/.test(raw)) return null;
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^/:]+\.[^/:]+:\d/.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  const bad: string[] = [], odd: string[] = [];
  if (!/^https?:$/.test(u.protocol)) return { site: u.protocol.slice(0, -1), host: '', bad: /^(javascript|data|vbscript|file|blob):$/.test(u.protocol) ? ['This isn’t a web address. It can run something on your device, so don’t open it.'] : [], odd: ['This opens an app rather than a website.'], clean: raw, dropped: 0 };
  const host = u.hostname, p = parse(host, { allowPrivateDomains: true }), site = p.domain ?? host, name = p.domainWithoutSuffix ?? '';
  if (!p.isIp && !p.domain && host !== 'localhost') return null;
  if (u.username || u.password) bad.push(`Everything before the @ is a decoy. The real site is ${site}.`);
  if (p.isIp) bad.push('It goes to a bare number instead of a name. Real companies don’t send links like this.');
  if (/(^|\.)xn--/.test(host)) bad.push('It uses letters from another alphabet, which can look the same as ordinary ones. If you expected a plain English name, it’s a fake.');
  const own = name.toLowerCase(), words = host.toLowerCase().split(/[.-]/);
  for (const [brand, real] of Object.entries(BRANDS)) {
    if (real.includes(site) || own === brand) continue;
    if (words.some((w) => w === brand)) bad.push(`It mentions ${brand}, but it doesn’t belong to ${real[0]}.`);
    else if (brand.length > 4 && words.some((w) => w.length > 4 && plain(w) === plain(brand))) bad.push(`It’s spelled to look like ${brand}, but it isn’t.`);
  }
  if (SHORT.includes(site)) odd.push('It’s a short link, so it hides where it ends up. I can’t see past it without opening it.');
  if (u.protocol === 'http:') odd.push('It isn’t encrypted. Others on the same network could read or change the page.');
  if (u.port) odd.push(`It uses an unusual door, port ${u.port}.`);
  if ((p.subdomain ?? '').split('.').filter(Boolean).length > 2) odd.push('It has a lot of parts before the real name, which is a common way to hide it.');
  if (/\.(exe|msi|scr|bat|cmd|apk|dmg|pkg|iso|js|vbs|jar|ps1)$/i.test(u.pathname)) odd.push('It downloads a program.');
  const inner = Array.from(u.searchParams.values()).find((v) => /^https?:\/\//i.test(v));
  if (inner) try { const h = new URL(inner).hostname; if (parse(h).domain !== p.domain) odd.push(`It may pass you on to ${h}.`); } catch { /* not a link after all */ }
  const gone = Array.from(new Set(Array.from(u.searchParams.keys()))).filter((k) => TRACK.test(k)), tidy = new URL(u.href);
  gone.forEach((k) => tidy.searchParams.delete(k));
  return { site, host, bad, odd, clean: gone.length ? tidy.href : u.href, dropped: gone.length };
}
