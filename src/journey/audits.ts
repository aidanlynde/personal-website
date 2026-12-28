// Lynde Engineering, in the words of www.lynde-engineering.com. Change them there first, then here.
export const LYNDE = {
  site: 'https://www.lynde-engineering.com/',
  sample: 'https://www.lynde-engineering.com/sample-audit.pdf',
  lead: 'I audit the systems your business runs on.',
  story: 'I find the flaws, the scaling problems and the security holes. You get a report in plain English, plus instructions your AI can work from.',
  book: 'Book a free 30-minute call',
};

export const AUDITS = [
  { name: 'Product and architecture audit', question: 'Am I building the right thing?', answer: 'Know what to build, what to cut and what to stop.' },
  { name: 'Prototype to production audit', question: 'Is it ready for real users?', answer: 'Know whether to launch it, fix it or rebuild it.' },
  { name: 'Security audit', question: 'Is it safe?', answer: 'Know what’s exposed and what to close first.' },
];

export const STEPS = [
  ['We talk', '30 minutes, free.'],
  ['I audit it', '5–7 business days, for a fixed fee.'],
  ['You get a report', 'Plain English for you, instructions for your AI.'],
  ['You choose', 'Hand it to your AI, your team or me.'],
];

/** pages of the sample report: picture, page number, what it shows */
export const PAGES: [string, number, string][] = [
  ['cover', 1, 'The cover'], ['verdict', 2, 'The answer, first'], ['order', 4, 'What to fix, in order'],
  ['finding', 5, 'Each problem, in plain English'], ['ai', 11, 'Then the part for your AI'], ['change', 17, 'The exact change, line by line'],
];
