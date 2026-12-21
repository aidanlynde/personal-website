// The journey's chapters, top to bottom. Each is placed at a distance along the trail (`at`, metres): its panel
// slides up, pins for `read` of scroll while the walk carries on at reading pace for `walk` metres, and slides
// away. The scroll between chapters is worked out from the distance (progress.ts), so moving a chapter keeps the
// pace even. Copy and links live here so content can change without touching the layout.
import { MARKS as M, type ChapterSpec } from './progress';

export type Chapter = ChapterSpec & {
  /** section number and short label, shown top-right and on the progress rail */
  n?: string;
  label: string;
  /** place names that clear out of the way of the view: hide after this fraction of the read (default: stay) */
  hide?: number;
  /** the panel is a card to read: the scene behind softens while it is up */
  card?: boolean;
};

export const CHAPTERS: Chapter[] = [
  // at the lake: the name, then the first steps along the shore
  { id: 'title', at: 0, read: 60, walk: 20, label: 'Stellisee' },
  { id: 'about', at: 250, read: 190, walk: 110, card: true, n: '01', label: 'About' },
  // along the 5-Seenweg, past Grindjisee and Grünsee
  { id: 'travel', at: 2500, read: 230, walk: 320, card: true, n: '02', label: 'Travel' },
  // the descent into Zermatt; the walk down the main street is the chapter itself
  { id: 'zermatt', at: M.town0 - 60, read: 210, walk: M.town1 - M.town0 + 60, hide: 0.3, n: '03', label: 'Zermatt' },
  // up the valley to Furi, under the gondolas to Schwarzsee, and up toward the Hörnli
  { id: 'projects', at: M.town1 + 1300, read: 200, walk: 300, card: true, n: '04', label: 'Projects' },
  { id: 'videos', at: M.furi + 1500, read: 180, walk: 280, card: true, n: '05', label: 'Videos' },
  { id: 'tools', at: M.schwarzsee + 700, read: 180, walk: 280, card: true, n: '06', label: 'Tools' },
  // the hut: a held establishing shot (camera.ts frames the hut with the peak behind)
  { id: 'hut', at: M.base - 40, read: 120, walk: 60, n: '07', label: 'Hörnli Hut' },
  // up the ridge while one line of type stays on screen
  { id: 'ridge', at: M.base + 260, read: 185, walk: 1000, hide: 0.8, n: '08', label: 'Hörnli Ridge' },
  { id: 'summit', at: M.end, read: 200, walk: 0, card: true, n: '09', label: 'Summit' },
];

export const PERSON = {
  name: ['Aidan', 'Lynde'],
  role: 'Senior product engineer · Founder, Lynde Engineering',
  bio: 'I’m a serial builder who wants to make technology feel more human. I’ve tried a lot of hobbies and explored a lot of places. When something sticks, I tend to build around it. That’s how Zermatt ended up in your browser.',
  portrait: '/aidan-lynde.webp',
  positions: ['Senior Product Engineer @ Vestian', 'Founder of Lynde Engineering'],
  facts: [
    ['Based', 'Chicago, IL'],
    ['Building', 'Palleto'],
    ['Next stop', 'Puerto Escondido, MX'],
  ] as [string, string][],
  links: [
    { label: 'Résumé', icon: 'resume' as const, href: '/pdfs/resume.pdf' },
    { label: 'Email', icon: 'mail' as const, href: 'mailto:aidanlynde@gmail.com' },
    { label: 'LinkedIn', icon: 'linkedin' as const, href: 'https://www.linkedin.com/in/aidan-lynde-1b97a31b4/' },
    { label: 'GitHub', icon: 'github' as const, href: 'https://github.com/aidanlynde' },
    { label: 'Strava', icon: 'strava' as const, href: 'https://www.strava.com/athletes/36497221' },
  ],
};

export const PROJECTS = [
  { title: 'Palleto', summary: 'Save color palettes from everyday inspiration.', meta: 'iOS · Founder · 2025', href: '/routes/projects/project-eleven' },
  { title: 'Peanuts', summary: 'Screen federal filings for potential class actions.', meta: 'Legal LLM · 2025', href: '/routes/projects/project-twelve' },
  { title: 'Slush', summary: 'Split bills and settle shared expenses with friends.', meta: 'P2P payments · Co-founder · 2023–25', href: '/routes/projects/project-three' },
  { title: 'Federated Learning Demo', summary: 'Train a shared model while keeping data local.', meta: 'ML · 2025', href: '/routes/projects/project-ten' },
];

export const CONSULTING = {
  pitch: 'Audit, build and launch: one engineer, end to end.',
  book: 'https://calendly.com/aidanlynde/lynde-engineering-free-consultation',
  more: '/routes/consulting',
};
