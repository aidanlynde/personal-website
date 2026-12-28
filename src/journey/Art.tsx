'use client';
// A picture for each project, in the inks of the landscape. Products are posters, full of ink; research is drawn as
// figures on paper, most of them from the work's own charts.
import type { Project } from './stops';
import styles from './art.module.css';

const DEEP = '#1f2e3f', SLATE = '#4c5d70', MID = '#8d9cab', PALE = '#c3cace', PAPER = '#e3e0d6';

/** Old Faithful's eruptions, as k-means grouped them (k-means-clust-5.png) */
const SHORT = 'M86 161h0M201 165h0M215 165h0M80 170h0M111 170h0M133 170h0M42 175h0M104 175h0M207 175h0M245 175h0M56 179h0M108 179h0M157 179h0M50 183h0M71 183h0M100 183h0M119 183h0M55 192h0M75 192h0M83 192h0M92 192h0M98 192h0M46 196h0M102 196h0M59 197h0M71 197h0M95 197h0M48 201h0M62 201h0M75 201h0M58 204h0M80 205h0M70 210h0M148 210h0M74 214h0M62 214h0M90 214h0M98 214h0M156 214h0M47 219h0M54 219h0M112 219h0M92 220h0M60 220h0M76 223h0M83 223h0M132 223h0M54 224h0M111 224h0M35 228h0M67 228h0M88 228h0M75 229h0M54 230h0M60 232h0M96 232h0M70 233h0M78 234h0M103 236h0M112 236h0M92 237h0M60 238h0M64 242h0M75 242h0M83 242h0M50 245h0M60 245h0M88 245h0M107 250h0M48 251h0M60 251h0M54 254h0M87 254h0M59 257h0M66 259h0M91 259h0M71 268h0M62 225h0M70 216h0M55 234h0M68 242h0M60 261h0M64 220h0M54 199h0M64 234h0M75 209h0M76 196h0';
const LONG = 'M365 32h0M337 41h0M269 46h0M320 46h0M300 49h0M275 55h0M293 58h0M301 58h0M322 58h0M329 58h0M334 58h0M259 63h0M346 63h0M293 65h0M276 68h0M297 68h0M318 68h0M328 68h0M349 68h0M356 68h0M215 72h0M301 72h0M261 77h0M276 77h0M342 77h0M349 77h0M317 80h0M224 81h0M294 81h0M312 81h0M261 82h0M247 86h0M253 86h0M269 86h0M324 86h0M337 86h0M309 86h0M314 86h0M329 89h0M197 89h0M224 89h0M240 89h0M279 89h0M285 89h0M301 89h0M345 89h0M308 92h0M294 94h0M245 95h0M265 95h0M288 95h0M312 95h0M321 95h0M337 95h0M346 96h0M232 99h0M240 99h0M272 99h0M279 99h0M284 99h0M309 99h0M290 99h0M318 99h0M267 100h0M337 100h0M244 103h0M296 103h0M328 103h0M312 104h0M322 104h0M341 104h0M302 107h0M224 108h0M236 108h0M257 108h0M273 108h0M285 108h0M308 108h0M314 108h0M209 112h0M245 112h0M261 112h0M269 112h0M277 112h0M318 112h0M325 112h0M333 112h0M340 112h0M288 113h0M302 113h0M296 116h0M316 116h0M360 116h0M259 117h0M305 117h0M285 117h0M338 117h0M251 121h0M269 121h0M275 121h0M293 121h0M362 121h0M316 122h0M257 123h0M337 124h0M237 126h0M245 126h0M308 126h0M330 126h0M275 127h0M199 130h0M294 130h0M312 130h0M279 130h0M245 131h0M305 131h0M221 135h0M268 135h0M289 135h0M328 135h0M309 136h0M289 140h0M110 143h0M221 143h0M236 143h0M255 143h0M261 143h0M269 148h0M253 148h0M261 148h0M173 152h0M268 154h0M199 156h0M300 96h0M284 123h0M283 113h0M264 105h0M305 59h0M280 77h0M264 117h0M290 108h0M337 127h0M314 136h0M329 114h0M324 99h0M289 117h0M273 86h0M249 113h0M273 148h0M320 117h0M329 84h0M279 125h0';

/** a run of text as bars: widths from the left edge x, one line every `step` */
const text = (x: number, y: number, step: number, widths: number[]) => widths.map((w, i) => `M${x} ${y + i * step}h${w}`).join('');

/** a page of a federal complaint, with the claim that was picked out */
function Peanuts() {
  return (
    <>
      <path fill={DEEP} d="M0 0h300v400H0z" />
      <path fill={SLATE} d="M96 34h178v300H96z" />
      <path fill={MID} d="M76 52h178v300H76z" />
      <path fill={PAPER} d="M56 70h178v330H56z" />
      <path stroke={DEEP} strokeWidth="5" d="M98 94h94M112 105h66" />
      <path stroke={DEEP} strokeWidth="3" d={text(74, 130, 11, [52, 40, 0, 46, 34]) + text(158, 141, 11, [56, 44, 0, 50])} />
      <path fill="none" stroke={DEEP} strokeWidth="1.6" d={[126, 137, 148, 159, 170].map((y) => `M143 ${y}q5 4 0 8`).join('')} />
      <path stroke={MID} strokeWidth="3" d={text(74, 204, 11, [142, 136, 142, 88]) + text(74, 326, 11, [142, 130, 142, 118, 142, 96])} />
      <path fill={SLATE} d="M38 250h214v58H38z" />
      <path stroke={PAPER} strokeWidth="3.5" d={text(74, 267, 12, [142, 126, 84])} />
      <circle cx="56" cy="279" r="6" fill={PAPER} />
    </>
  );
}

/** a map of lots with one picked out */
function Unrealist() {
  const lots: string[] = [], some: string[] = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const x = c * 54 - 60 + Math.floor(c / 2) * 16, y = r * 40 - 40 + Math.floor(r / 2) * 18;
    ((r * 5 + c * 3) % 7 === 2 ? some : lots).push(`M${x} ${y}h50v36h-50z`);
  }
  return (
    <>
      <path fill={PALE} d="M0 0h300v400H0z" />
      <g transform="rotate(-18 150 200)">
        <path fill={PAPER} d={lots.join('')} />
        <path fill={MID} d={some.join('')} />
      </g>
      <path fill="none" stroke={SLATE} strokeWidth="30" d="M-20 352C70 330 96 398 176 356S270 262 330 268" />
      <path fill={DEEP} d="M150 262c-14-34-52-58-52-98a52 52 0 0 1 104 0c0 40-38 64-52 98z" />
      <path fill={PAPER} d="M150 134l27 23v29h-19v-18h-16v18h-19v-29z" />
    </>
  );
}

/** one bill, four shares */
function Slush() {
  const zig = (y: number, back = false) => {
    const xs = Array.from({ length: 17 }, (_, i) => 74 + i * 9.5);
    return (back ? xs.reverse() : xs).map((x, i) => `${x} ${y + (i % 2 ? 6 : 0)}`).join('L');
  };
  return (
    <>
      <path fill={MID} d="M0 0h300v400H0z" />
      {[[0, -14, 0], [1, 18, 12], [2, -22, 24], [3, 12, 36]].map(([i, dx, dy]) => {
        const y = 34 + i * 74;
        return (
          <g key={i} transform={`translate(${dx} ${dy})`}>
            <path fill={DEEP} opacity=".28" transform="translate(7 8)" d={`M${zig(y)}L${zig(y + 74, true)}z`} />
            <path fill={PAPER} d={`M${zig(y)}L${zig(y + 74, true)}z`} />
            <path stroke={SLATE} strokeWidth="3.5" d={text(92, y + 24, 14, [[70, 52, 62], [58, 74, 46], [66, 40, 72], [48, 64, 56]][i]) + text(194, y + 24, 14, [16, 16, 16])} />
          </g>
        );
      })}
    </>
  );
}

/** everyone keeps their own data; only the model travels */
function Learning() {
  const at = [[62, 70], [338, 70], [48, 222], [352, 222], [200, 262]];
  return (
    <>
      <path fill="none" stroke={DEEP} strokeWidth="1.5" strokeDasharray="5 5" d={at.map(([x, y]) => `M200 136L${x} ${y}`).join('')} />
      {at.map(([x, y], k) => (
        <g key={k}>
          <circle cx={x} cy={y} r="30" fill={PAPER} stroke={DEEP} strokeWidth="1.5" />
          <path stroke={k % 2 ? SLATE : DEEP} strokeWidth="5" strokeLinecap="round"
            d={Array.from({ length: 11 }, (_, i) => { const a = i * 2.4 + k, r = 6.4 * Math.sqrt(i); return `M${(x + r * Math.cos(a)).toFixed(1)} ${(y + r * Math.sin(a)).toFixed(1)}h0`; }).join('')} />
        </g>
      ))}
      <circle cx="200" cy="136" r="44" fill={SLATE} />
      <path fill="none" stroke={PAPER} strokeWidth="1.5" d="M178 118L200 108L222 118M178 118L200 136L222 118M178 154L200 136L222 154M178 154L200 164L222 154M178 118v36M222 118v36" />
      <path stroke={PAPER} strokeWidth="9" strokeLinecap="round" d="M178 118h0M178 154h0M200 108h0M200 136h0M200 164h0M222 118h0M222 154h0" />
    </>
  );
}

const Clusters = () => (
  <>
    <path stroke={MID} strokeWidth="7" strokeLinecap="round" d={SHORT} />
    <path stroke={DEEP} strokeWidth="7" strokeLinecap="round" d={LONG} />
  </>
);

const DRAWN: Partial<Record<Project['id'], () => JSX.Element>> = { peanuts: Peanuts, unrealist: Unrealist, slush: Slush, learning: Learning, ml: Clusters };
const PALLETO = ['#D14B2D', '#1F1B19', '#C9B591', '#5A6E64', '#EFE7D7'];
export const isPoster = (id: Project['id']) => ['peanuts', 'palleto', 'unrealist', 'slush'].includes(id);

/** `live`: Palleto's photo in its own colours, which is what the app is about */
export default function Art({ id, live = false }: { id: Project['id']; live?: boolean }) {
  const Drawn = DRAWN[id], poster = isPoster(id);
  return (
    <span aria-hidden="true" className={styles.art} data-kind={poster ? 'poster' : 'figure'} data-live={live}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {Drawn ? <svg viewBox={poster ? '0 0 300 400' : '0 0 400 300'} preserveAspectRatio="xMidYMid slice"><Drawn /></svg> : <img src={`/images/work/${id}.webp`} alt="" draggable={false} />}
      {id === 'palleto' && <><i /><span className={styles.swatches}>{PALLETO.map((c) => <b key={c} style={{ background: c }} />)}</span></>}
    </span>
  );
}
