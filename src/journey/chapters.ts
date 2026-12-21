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
  bio: 'I’m a serial builder who wants to shape the future of technology and the human experience. I’ve tried a lot of hobbies and explored a lot of places. When something sticks, I tend to build around it.',
  portrait: '/aidan-lynde.webp',
  positions: ['Senior Product Engineer @ Vestian', 'Founder of Lynde Engineering'],
  facts: [
    ['Based', 'Chicago, IL'],
    ['Building', 'Since 2013'],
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
  {
    id: 'peanuts', title: 'Peanuts', status: 'Active', role: 'Consultant', services: ['Security audit', 'MVP build', 'Ongoing support'], summary: 'Screen federal filings for potential class actions.',
    story: 'My pipeline extracts claims and company names from complaints and flags uncertain cases for human review. Researchers can trace each finding back to the original filing.',
    stack: 'Python · Claude · Prefect · PostgreSQL · Next.js',
    disclosure: 'Private client project. The demo and source code aren’t public.',
    links: [['Email the CEO', 'mailto:jake.r.newland01@gmail.com']],
  },
  {
    id: 'palleto', title: 'Palleto', status: 'On hold', role: 'Founder', summary: 'Turn photos into color palettes and mood boards.',
    story: 'As the sole founder, I designed and built the iOS app. You can capture a detail like the pattern on a jacket, save its colors and find it again in a searchable collection.',
    stack: 'React Native · Expo · FastAPI · Firebase · PostgreSQL',
    links: [['Palleto Labs', 'https://www.palleto-labs.com/']],
  },
  {
    id: 'slush', title: 'Slush', status: 'Archived', role: 'Co-founder', summary: 'Split restaurant bills and settle up with friends.',
    story: 'I led product design and engineering, from our first whiteboard sketch to a mobile checkout powered by Stripe Connect. I also designed the brand while my partners worked with restaurants.',
    stack: 'React Native · Next.js · FastAPI · Stripe Connect',
    links: [['Website', 'https://www.slush-app.com/'], ['Backend', 'https://github.com/Slush-Community/slushbrain'], ['Frontend', 'https://github.com/Slush-Community/slushface'], ['Whitepaper', '/pdfs/slush-whitepaper.pdf'], ['Concept', '/pdfs/open-slush-concept-design.pdf']],
  },
  {
    id: 'learning', title: 'Federated Learning', status: 'Archived', role: 'Researcher & developer', summary: 'Train a shared model without pooling private data.',
    story: 'I wanted to show investors how participants can collaborate without sharing their raw data. Each participant trains locally and sends only model updates. You can follow the training rounds in the browser or run inference through the API.',
    stack: 'React · Python · FastAPI · Docker',
    links: [['Live demo', 'https://ppfl-demo.vercel.app/'], ['API docs', 'https://ppfl-demo-production.up.railway.app/docs'], ['Frontend', 'https://github.com/aidanlynde/ppfl-demo-frontend'], ['Backend', 'https://github.com/aidanlynde/ppfl-demo']],
  },
] as const;

export const RESEARCH_PROJECTS = [
  {
    id: 'energy', title: 'Energy Consumption Analysis', status: '2023',
    summary: 'Compare energy use and emissions across countries.',
    story: 'I combined IEA and World Bank data to see how reliance on coal, oil and renewables varied with economic growth. I grouped countries by their energy use and mapped the results.',
    stack: 'Environmental economics · Regression · Clustering',
    links: [['Paper', 'https://github.com/aidanlynde/energy-consumption-analysis/blob/main/energy-consumption-analysis/ECO415_dataproject_Lynde_Aidan.pdf'], ['Code', 'https://github.com/aidanlynde/energy-consumption-analysis']],
  },
  {
    id: 'econometrics', title: 'Applied Econometrics', status: '2023',
    summary: 'Test economic hypotheses with real data in R.',
    story: 'For ECON 471 at UIUC, Kareem B., Luigi D. and I worked through problem sets using regression, instrumental variables and panel data. I also simulated data to test statistical assumptions.',
    stack: 'UIUC · ECON 471 · R',
    links: [['Problem sets', 'https://github.com/aidanlynde/applied-econometrics']],
  },
  {
    id: 'ml', title: 'Applied Machine Learning', status: '2023–24',
    summary: 'Explore clusters and train neural networks.',
    story: 'In ECON 491 at UIUC, I used k-means to discover groups in unlabeled data and trained neural networks to model nonlinear relationships. I chose the data and designed the features for my experiments.',
    stack: 'UIUC · ECON 491 · Neural networks · K-means',
    links: [['Projects', 'https://github.com/aidanlynde/Applied-Machine-Learning']],
  },
  {
    id: 'auth', title: 'FastAPI Auth Templates', status: '2024',
    summary: 'Add Firebase sign-in to a new app.',
    story: 'I paired a FastAPI backend with a Next.js frontend so I could reuse the same login flow across projects. Firebase handles email and password sign-in, OAuth and database synchronization.',
    stack: 'FastAPI · Firebase · Next.js · Google Cloud',
    links: [['FastAPI template', 'https://github.com/aidanlynde/Python-FastAPI-TEMPLATE'], ['Next.js template', 'https://github.com/aidanlynde/Next-js-TEMPLATE']],
  },
] as const;
