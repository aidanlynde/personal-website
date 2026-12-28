// The journey's stops, top to bottom, each at a distance along the trail (`at`, metres). One scroll flies from one to
// the next (progress.ts). Copy and links live here so content can change without touching the layout.
import { MARKS as M, Tour } from './progress';

export type Chapter = {
  id: string;
  /** what the address bar shows (#slug) */
  slug: string;
  /** its name on the elevation profile */
  label: string;
  at: number;
};

export const CHAPTERS: Chapter[] = [
  { id: 'title', slug: '', label: 'Start', at: 0 }, // Stellisee
  { id: 'about', slug: 'about', label: 'About', at: 2300 }, // the 5-Seenweg past Grindjisee
  { id: 'projects', slug: 'projects', label: 'Projects', at: 5000 }, // above Findeln
  { id: 'research', slug: 'research', label: 'Research', at: 6300 }, // past Findeln, the Matterhorn straight ahead
  { id: 'travel', slug: 'travel', label: 'Travel', at: M.town0 - 216 }, // over the roofs of Zermatt
  { id: 'videos', slug: 'videos', label: 'Videos', at: M.furi + 1488 },
  { id: 'tools', slug: 'tools', label: 'Tools', at: M.schwarzsee + 863 },
  { id: 'hut', slug: 'consulting', label: 'Work with me', at: M.base + 113 }, // the Hörnli Hut, the peak behind it
  { id: 'summit', slug: 'summit', label: 'Summit', at: M.end },
];

/** the one tour the page and the canvas share */
export const tour = new Tour(CHAPTERS.length - 1);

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
    id: 'peanuts', title: 'Peanuts', status: 'Active', year: '2026', role: 'Consultant', services: ['Security audit', 'MVP build', 'Ongoing support'], summary: 'Screen federal filings for potential class actions.',
    story: 'My pipeline extracts claims and company names from complaints and flags uncertain cases for human review. Researchers can trace each finding back to the original filing.',
    stack: 'Python · Claude · Prefect · PostgreSQL · Next.js',
    disclosure: 'Private client project. The demo and source code aren’t public.',
    links: [['Email the CEO', 'mailto:jake.r.newland01@gmail.com']],
  },
  {
    id: 'palleto', title: 'Palleto', status: 'On hold', year: '2026', role: 'Founder', summary: 'Turn photos into color palettes and mood boards.',
    story: 'As the sole founder, I designed and built the iOS app. You can capture a detail like the pattern on a jacket, save its colors and find it again in a searchable collection.',
    stack: 'React Native · Expo · FastAPI · Firebase · PostgreSQL',
    links: [['Palleto Labs', 'https://www.palleto-labs.com/']],
  },
  {
    id: 'unrealist', title: 'Unrealist', status: 'Archived', year: '2026', role: 'Consultant',
    services: ['MVP build', 'Security audit'],
    summary: 'Browse listings on a real estate investor network.',
    story: 'I helped build the MVP for Unrealist’s property map so investors could explore listings by location. I also worked with the team on security audits and helped implement security controls.',
    links: [['Website', 'https://unrealist.ai/']],
  },
  {
    id: 'slush', title: 'Slush', status: 'Archived', year: '2023–2025', role: 'Co-founder', summary: 'Split restaurant bills and settle up with friends.',
    story: 'I led product design and engineering, from our first whiteboard sketch to a mobile checkout powered by Stripe Connect. I also designed the brand while my partners worked with restaurants.',
    stack: 'React Native · Next.js · FastAPI · Stripe Connect',
    links: [['Website', 'https://www.slush-app.com/'], ['Backend', 'https://github.com/Slush-Community/slushbrain'], ['Frontend', 'https://github.com/Slush-Community/slushface'], ['Whitepaper', '/pdfs/slush-whitepaper.pdf'], ['Concept', '/pdfs/open-slush-concept-design.pdf']],
  },
] as const;

export const RESEARCH_PROJECTS = [
  {
    id: 'learning', title: 'Federated Learning', status: '2025', role: 'Researcher & developer', summary: 'Train a shared model without pooling private data.',
    story: 'I wanted to show investors how participants can collaborate without sharing their raw data. Each participant trains locally and sends only model updates. You can follow the training rounds in the browser or run inference through the API.',
    stack: 'React · Python · FastAPI · Docker',
    links: [['Live demo', 'https://ppfl-demo.vercel.app/'], ['API docs', 'https://ppfl-demo-production.up.railway.app/docs'], ['Frontend', 'https://github.com/aidanlynde/ppfl-demo-frontend'], ['Backend', 'https://github.com/aidanlynde/ppfl-demo']],
  },
  {
    id: 'ml', title: 'Applied Machine Learning', status: '2023–24',
    summary: 'Explore clusters and train neural networks.',
    story: 'In ECON 491 at UIUC, I used k-means to discover groups in unlabeled data and trained neural networks to model nonlinear relationships. I chose the data and designed the features for my experiments.',
    stack: 'UIUC · ECON 491 · Neural networks · K-means',
    links: [['Projects', 'https://github.com/aidanlynde/Applied-Machine-Learning']],
  },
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
] as const;
