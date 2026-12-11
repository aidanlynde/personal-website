// The journey's chapters, top to bottom. Each is a `gap` of empty scroll where the camera travels, then a panel
// that slides up, pins for `read` of scroll while the camera all but holds, and slides away (units: viewport-height
// percent; see progress.ts). Copy and links live here so content can change without touching the layout.
import type { ChapterSpec } from './progress';

export type Chapter = ChapterSpec & {
  /** section number and short label, shown top-right and on the progress rail */
  n?: string;
  label: string;
  /** place names that clear out of the way of the view: hide after this fraction of the read (default: stay) */
  hide?: number;
};

export const CHAPTERS: Chapter[] = [
  // at the lake: hold on the name, then walk down to the shore
  { id: 'title', gap: 0, read: 70, cam: { at: 'lake' }, drift: 0, label: 'Stellisee' },
  { id: 'about', gap: 140, read: 190, cam: { at: 'shore' }, drift: 18, n: '01', label: 'About' },
  // out over the slopes above the valley; a slow glide while the map is in use
  { id: 'travel', gap: 230, read: 230, cam: { at: 'town', m: -1500 }, drift: 140, n: '02', label: 'Travel' },
  // the descent into Zermatt, then the flight down the main street is the chapter itself
  { id: 'zermatt', gap: 260, read: 380, cam: { at: 'town', m: -40 }, end: { at: 'townOut' }, hide: 0.3, n: '03', label: 'Zermatt' },
  { id: 'projects', gap: 260, read: 200, cam: { between: ['townOut', 'base'], f: 0.3 }, drift: 50, n: '04', label: 'Projects' },
  { id: 'videos', gap: 220, read: 170, cam: { between: ['townOut', 'base'], f: 0.55 }, drift: 50, n: '05', label: 'Videos' },
  { id: 'tools', gap: 220, read: 170, cam: { between: ['townOut', 'base'], f: 0.8 }, drift: 50, n: '06', label: 'Tools' },
  // the hut: a held establishing shot (camera.ts frames the hut with the peak behind)
  { id: 'hut', gap: 300, read: 220, cam: { at: 'base' }, drift: 0, n: '07', label: 'Hörnli Hut' },
  // up the ridge while one line of type stays on screen
  { id: 'ridge', gap: 160, read: 260, cam: { at: 'base', m: 160 }, end: { at: 'summit', m: -420 }, hide: 0.8, n: '08', label: 'Hörnli Ridge' },
  { id: 'summit', gap: 260, read: 200, cam: { at: 'summit' }, end: { at: 'summit' }, n: '09', label: 'Summit' },
];

export const PERSON = {
  name: ['Aidan', 'Lynde'],
  role: 'Senior product engineer · Founder, Lynde Engineering',
  bio: 'I build products people actually use: end to end, from the first sketch to the thing in your pocket.',
  portrait: '/hero-portrait.jpg',
  facts: [
    ['Based', 'Chicago, IL'],
    ['Building', 'Vestian · product engineering'],
    ['Next stop', 'Puerto Escondido, MX'],
  ] as [string, string][],
  links: [
    { label: 'Résumé', href: '/pdfs/resume.pdf' },
    { label: 'Email', href: 'mailto:aidanlynde@gmail.com' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/aidan-lynde-1b97a31b4/' },
    { label: 'GitHub', href: 'https://github.com/aidanlynde' },
    { label: 'Strava', href: 'https://www.strava.com/athletes/36497221' },
  ],
};

export const PROJECTS = [
  { title: 'Palleto', meta: 'iOS · Founder · 2025', href: '/routes/projects/project-eleven' },
  { title: 'Peanuts', meta: 'Legal LLM · 2025', href: '/routes/projects/project-twelve' },
  { title: 'Slush', meta: 'P2P payments · Co-founder · 2023–25', href: '/routes/projects/project-three' },
  { title: 'Federated Learning Demo', meta: 'ML · 2025', href: '/routes/projects/project-ten' },
];

export const CONSULTING = {
  pitch: 'Audit, build and launch: one engineer, end to end.',
  book: 'https://calendly.com/aidanlynde/lynde-engineering-free-consultation',
  more: '/routes/consulting',
};
