export const CALENDLY_URL = "https://calendly.com/aidanlynde/lynde-engineering-free-consultation";

/* ─── Data ─────────────────────────────────────────────────── */

export const PHASES = [
  {
    num: "01 · AUDIT",
    title: "Find what's broken before it breaks you.",
    desc: "Security gaps, broken flows, deploy bottlenecks — mapped in one document with a clear plan to fix each one.",
    bullets: ["Code & infra review", "Security audit", "Auth & data flows", "Performance & cost"],
  },
  {
    num: "02 · BUILD",
    title: "Prototype to production, properly.",
    desc: "Auth, databases, payments, dashboards, deploys. Real software with the parts that demos always skip.",
    bullets: ["Auth + user systems", "Stripe & payments", "Backend / API", "AI workflows"],
  },
  {
    num: "03 · LAUNCH",
    title: "Get it in front of real users.",
    desc: "App Store, TestFlight, marketing site, analytics, contact funnels, and the launch-day checklist that actually works.",
    bullets: ["TestFlight / Play Store", "Marketing site", "Analytics + funnels", "Launch-day support"],
  },
];

export const PROCESS = [
  {
    n: 1, when: "DAY 0", title: "Discovery call",
    desc: "A free 30-minute conversation to understand the product, the current state, and what ‘done’ looks like.",
    deliverable: "free · 30 min",
  },
  {
    n: 2, when: "WEEK 1", title: "Scope & proposal",
    desc: "A written scope with clear milestones, fixed fee or weekly retainer, and a no-jargon roadmap to launch.",
    deliverable: "scope.pdf",
  },
  {
    n: 3, when: "WEEK 2–6", title: "Build & demo weekly",
    desc: "Heads-down build with weekly Loom demos and a shared Linear/Notion. You always know exactly where we are.",
    deliverable: "weekly demos",
  },
  {
    n: 4, when: "LAUNCH", title: "Ship & hand off",
    desc: "Deploy, submit, monitor. Full handoff doc plus 30 days of post-launch support included on every engagement.",
    deliverable: "+30 days support",
  },
];

type Package = {
  name: string;
  price: string;
  desc: string;
  meta: string[];
  featured?: boolean;
  incl: string[];
};

export const PACKAGES: Package[] = [
  {
    name: "Software Clarity Audit",
    price: "$750 – $2,000",
    desc: "Understand exactly what is broken, risky, or holding your product back.",
    meta: ["1 week", "Fixed fee", "Async"],
    incl: [
      "Full code & infra walkthrough",
      "Security & auth gap analysis",
      "Prioritized fix list with effort estimates",
      "60-min readout call",
    ],
  },
  {
    name: "Prototype to Production",
    price: "$3,000 – $8,000+",
    desc: "The flagship path — turn a prototype, no-code app, or messy codebase into a reliable product.",
    meta: ["3–6 weeks", "Fixed fee", "Weekly demos"],
    featured: true,
    incl: [
      "Auth, payments, database, deploy",
      "Production hardening & monitoring",
      "Weekly Loom demos & shared Linear",
      "30 days of post-launch support",
    ],
  },
  {
    name: "MVP Build Sprint",
    price: "$6,000 – $18,000+",
    desc: "Full discovery, scope, UI direction, buildout, deployment, and launch support — from idea to live product.",
    meta: ["6–10 weeks", "Milestone billing", "Weekly demos"],
    incl: [
      "Discovery + scope + UI direction",
      "Full-stack build (web or mobile)",
      "App Store / TestFlight prep",
      "Launch site, analytics, and funnel",
    ],
  },
  {
    name: "AI Workflow Automation",
    price: "$2,000 – $8,000+",
    desc: "Practical AI tools, dashboards, and workflow automation that cut real manual work out of your business.",
    meta: ["2–4 weeks", "Fixed fee", "Async"],
    incl: [
      "Process mapping & quick wins",
      "Integrations (Slack, email, Sheets)",
      "Custom dashboards & assistants",
      "Hand-off documentation",
    ],
  },
];

export const TRUST = [
  { key: "RESPONSE", val: "Under 24h", accent: true },
  { key: "COMMS", val: "Weekly Loom demos" },
  { key: "BILLING", val: "Fixed or weekly" },
  { key: "NDA", val: "Always available" },
];

export const FAQS = [
  {
    q: "What if my code or product is in really rough shape?",
    a: "That’s exactly the situation I work in. Most engagements start with a half-built prototype, a no-code app outgrown by its own success, or a codebase passed between contractors. The audit step is built to handle this — I’ll tell you exactly what’s salvageable, what needs to be rebuilt, and what to do next.",
  },
  {
    q: "How fast can we move?",
    a: "Discovery calls usually happen within the same week. Most audits take 5–7 business days. A typical Prototype-to-Production engagement kicks off within 1–2 weeks of signing scope and ships in 3–6 weeks. If you have a real deadline, tell me on the call — I’ll be honest about whether it’s possible.",
  },
  {
    q: "What stack do you work in?",
    a: "Web: TypeScript, Next.js, React, FastAPI, Node, PostgreSQL, Firebase, Stripe, Vercel. Mobile: React Native / Expo with EAS for deployment. AI: OpenAI, Claude, vector databases, and the usual orchestration tooling. If you already have a stack, I’ll meet you there.",
  },
  {
    q: "Do you take equity instead of cash?",
    a: "Not as a primary payment model. For unusual situations I’m open to a small equity component on top of a cash floor, but I default to fixed-fee or weekly retainer so incentives stay clear on both sides.",
  },
  {
    q: "Will you sign an NDA?",
    a: "Yes — happy to sign yours, or I can send a simple mutual NDA. Either way, I never work on directly competing products in parallel.",
  },
  {
    q: "What happens after launch?",
    a: "Every engagement includes 30 days of post-launch support — bug fixes, monitoring tweaks, and small adjustments. After that I offer a part-time retainer if you want me to keep an eye on the product as it grows, or a clean handoff if you have an internal team ready to take it over.",
  },
];
