// src/app/page.tsx — personal landing page
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import LandingVideo from "./components/landing/LandingVideo";
import NewsletterForm from "./components/landing/NewsletterForm";
import "./landing.css";

export const metadata: Metadata = {
  title: "Aidan Lynde",
  description: "Engineer and founder of Lynde Engineering. I build software from wherever I happen to be.",
};

const CALENDLY_URL = "https://calendly.com/aidanlynde/lynde-engineering-free-consultation";
const EMAIL_URL = "mailto:aidanlynde@gmail.com";
const LINKEDIN_URL = "https://www.linkedin.com/in/aidan-lynde-1b97a31b4/";
const GITHUB_URL = "https://github.com/aidanlynde";
const STRAVA_URL = "https://www.strava.com/athletes/36497221";
// TODO: placeholders — fill these in.
const YOUTUBE_URL = "#videos";
const PRODUCTS_URL = "#products";
const HERO_LOCATION = "[LOCATION]";
const NOW = {
  location: "[CITY, COUNTRY]",
  nextStop: "[NEXT CITY]",
  building: "[CURRENT PROJECT]",
  slots: "[N]",
};

const NAV = [
  { label: "Consulting", href: "/routes/consulting" },
  { label: "Tools", href: "/routes/projects" },
  { label: "Products", href: PRODUCTS_URL },
  { label: "Travel", href: "/routes/travel" },
  { label: "Videos", href: YOUTUBE_URL },
];

const ROUTES = [
  { n: "01", kicker: "Hire me", title: "Consulting", desc: "Audit, build & launch — one engineer, end to end.", href: "/routes/consulting" },
  { n: "02", kicker: "Use them", title: "Tools", desc: "Apps and utilities I've built and shipped.", href: "/routes/projects" },
  { n: "03", kicker: "Shop", title: "Products", desc: "Templates, guides & kits from the work.", href: PRODUCTS_URL, soon: true },
  { n: "04", kicker: "Follow along", title: "Travel", desc: "Where I've been, where I'm headed, how I work on the road.", href: "/routes/travel" },
  { n: "05", kicker: "Watch", title: "Videos", desc: "Documentary-style essays on YouTube.", href: YOUTUBE_URL },
];

const svgProps = {
  width: 15,
  height: 15,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const SOCIAL = [
  {
    label: "Email",
    href: EMAIL_URL,
    icon: (
      <svg {...svgProps}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 7l9 6 9-6" />
      </svg>
    ),
  },
  {
    label: "LinkedIn",
    href: LINKEDIN_URL,
    icon: (
      <svg {...svgProps}>
        <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z" />
        <rect x="2" y="9" width="4" height="12" />
        <circle cx="4" cy="4" r="2" />
      </svg>
    ),
  },
  {
    label: "GitHub",
    href: GITHUB_URL,
    icon: (
      <svg {...svgProps}>
        <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
      </svg>
    ),
  },
  {
    label: "Strava",
    href: STRAVA_URL,
    icon: (
      <svg {...svgProps}>
        <path d="M3 20l6-12 6 12" />
        <path d="M13 16l3 6 3-6" />
      </svg>
    ),
  },
];

const isExternal = (href: string) => href.startsWith("http") || href.startsWith("mailto:");

function SmartLink({ href, className, children, ...rest }: { href: string; className?: string; children: React.ReactNode; "aria-label"?: string }) {
  if (isExternal(href) || href.startsWith("#")) {
    const ext = href.startsWith("http");
    return (
      <a href={href} className={className} {...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className} {...rest}>
      {children}
    </Link>
  );
}

export default function Home() {
  return (
    <div className="landing">
      {/* ── Hero ── */}
      <section className="hero">
        <Image
          src="/hero.jpg"
          alt="Rocks and surf on a beach at sunset"
          fill
          priority
          sizes="100vw"
          className="hero-img"
        />
        <header className="wrap site-header">
          <Link href="/" className="wordmark">
            Aidan Lynde
          </Link>
          <nav aria-label="Main" className="main-nav">
            {NAV.map((n) => (
              <SmartLink key={n.label} href={n.href} className="navlink">
                {n.label}
              </SmartLink>
            ))}
          </nav>
          <nav aria-label="Social" className="social-nav">
            {SOCIAL.map((s) => (
              <SmartLink key={s.label} href={s.href} className="icon" aria-label={s.label}>
                {s.icon}
              </SmartLink>
            ))}
          </nav>
          <a href={CALENDLY_URL} target="_blank" rel="noopener noreferrer" className="mobile-cta">
            Book a call →
          </a>
        </header>

        <div className="wrap hero-copy">
          <h1>I build software from wherever I happen to be.</h1>
          <p>Engineer and founder of Lynde Engineering.</p>
          <div className="hero-actions">
            <a href={CALENDLY_URL} target="_blank" rel="noopener noreferrer" className="btn">
              Book a free consultation →
            </a>
          </div>
        </div>

        <div className="hero-foot">
          <div className="wrap">
            <span>{HERO_LOCATION} · Golden hour</span>
            <span className="scroll-hint">Scroll ↓</span>
          </div>
        </div>
      </section>

      {/* ── How I work ── */}
      <section className="wrap how">
        <div className="how-copy">
          <span className="label">How I work</span>
          <h2>
            Laptop on the train. <span className="green">Boots on the ridge.</span>
          </h2>
          <p>
            Client work, products and tools get built from wherever I am. The rest of the day goes to getting somewhere
            worth being.<span className="desktop-only"> Both end up on this site.</span>
          </p>
        </div>
        <div className="clips">
          <LandingVideo
            src="/videos/work.mp4"
            poster="/videos/work-poster.jpg"
            caption="IMG_8797 · The office"
            fallbackDuration={12}
          />
          <LandingVideo
            src="/videos/wander.mp4"
            poster="/videos/wander-poster.jpg"
            caption="IMG_8526 · After hours"
            fallbackDuration={7}
            className="clip-offset"
          />
        </div>
      </section>

      {/* ── Where to next ── */}
      <section className="wrap next">
        <div className="next-head">
          <h2>Where to next.</h2>
          <p>Hire me, use what I&apos;ve built, or follow along. Everything I make lives somewhere below.</p>
        </div>
        <nav aria-label="Where to go" className="routes">
          {ROUTES.map((r) => (
            <SmartLink key={r.title} href={r.href} className="route">
              <div className="route-top">
                <span>
                  {r.n} · {r.kicker}
                </span>
                {r.soon ? <span className="soon">Soon</span> : <span className="arrow">↗</span>}
              </div>
              <div className="route-title">{r.title}</div>
              <div className="route-desc">{r.desc}</div>
            </SmartLink>
          ))}
        </nav>
      </section>

      {/* ── Newsletter + terminal ── */}
      <section id="field-notes" className="wrap lower">
        <div className="nl">
          <span className="label">The newsletter</span>
          <h2>
            Dispatches from building <span className="green">on the move.</span>
          </h2>
          <p>
            What I shipped, where <span className="desktop-only">I shipped it </span>from, and the tools that made it
            work. Subscribers hear about new products first.
          </p>
          <NewsletterForm />
        </div>
        <div className="term" aria-label="What I'm up to now">
          <div className="term-bar">
            <span className="dot" style={{ background: "#FF5F57" }} />
            <span className="dot" style={{ background: "#FEBC2E" }} />
            <span className="dot" style={{ background: "#28C840" }} />
            <span className="term-title">~/aidan — now</span>
          </div>
          <div className="term-body">
            <div>
              <span className="mint">›</span> ~/now $ <span className="white">status --live</span>
            </div>
            <div>
              <span className="mint">✓</span> location · {NOW.location}
            </div>
            <div>
              <span className="mint">✓</span> next stop · {NOW.nextStop}
            </div>
            <div>
              <span className="amber">▲</span> building · {NOW.building}
            </div>
            <div>
              <span className="mint">✓</span> consulting · {NOW.slots} slots open
            </div>
            <div className="term-cta mint">
              book{" "}
              <a href={CALENDLY_URL} target="_blank" rel="noopener noreferrer" className="white">
                --free-call
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="wrap site-footer">
        <span className="desktop-only">© 2026 Aidan Lynde · Powered by Next.js &amp; Vercel</span>
        <div className="foot-links desktop-only">
          <a href="/pdfs/resume.pdf" target="_blank" rel="noopener noreferrer">Resume</a>
          <a href={EMAIL_URL}>Email</a>
          <a href={CALENDLY_URL} target="_blank" rel="noopener noreferrer">Book a call →</a>
        </div>
        <div className="foot-links mobile-only">
          <a href={GITHUB_URL}>GitHub</a>
          <a href={LINKEDIN_URL}>LinkedIn</a>
          <a href={STRAVA_URL}>Strava</a>
          <a href={EMAIL_URL}>Email</a>
        </div>
        <span className="mobile-only">© 2026 Aidan Lynde</span>
      </footer>
    </div>
  );
}
