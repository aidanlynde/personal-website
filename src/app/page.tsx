// src/app/page.tsx — personal landing page
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import AnimatedHeadline from "./components/landing/AnimatedHeadline";
import LandingVideo from "./components/landing/LandingVideo";
import NewsletterForm from "./components/landing/NewsletterForm";
import NowTerminal, { type NowStatus } from "./components/landing/NowTerminal";
import PixelIcon, { type CardIconName } from "./components/landing/PixelIcon";
import PixelMorph from "./components/landing/PixelMorph";
import "./landing.css";

export const metadata: Metadata = {
  title: "Aidan Lynde",
  description: "Senior product engineer and founder of Lynde Engineering. I build products people actually use.",
};

const CALENDLY_URL = "https://calendly.com/aidanlynde/lynde-engineering-free-consultation";
const EMAIL_URL = "mailto:aidanlynde@gmail.com";
const LINKEDIN_URL = "https://www.linkedin.com/in/aidan-lynde-1b97a31b4/";
const GITHUB_URL = "https://github.com/aidanlynde";
const STRAVA_URL = "https://www.strava.com/athletes/36497221";
// Update these as you move around.
const NOW: NowStatus = {
  location: "Chicago, IL",
  nextStop: "Puerto Escondido, MX",
  building: "Vestian · senior product engineer",
  slots: 2,
  timeZone: "America/Chicago",
};

// Items without an href are shown as "Soon" and aren't clickable.
type NavItem = { label: string; href?: string };
const NAV: NavItem[] = [
  { label: "Consulting", href: "/routes/consulting" },
  { label: "Tools", href: "/routes/tools" },
  { label: "Products" },
  { label: "Travel", href: "/routes/travel" },
  { label: "Videos" },
];

type RouteCard = {
  n: string;
  kicker: string;
  title: string;
  desc: string;
  icon: CardIconName;
  cta: string;
  href?: string;
  featured?: boolean;
};
const ROUTES: RouteCard[] = [
  { n: "01", kicker: "Hire me", title: "Consulting", desc: "Audit, build & launch — one engineer, end to end.", icon: "consulting", cta: "See how I can help", href: "/routes/consulting", featured: true },
  { n: "02", kicker: "Use them", title: "Tools", desc: "Apps and utilities I've built and shipped.", icon: "tools", cta: "Browse tools", href: "/routes/tools" },
  { n: "03", kicker: "Shop", title: "Products", desc: "Templates, guides & kits from the work.", icon: "products", cta: "Coming soon" },
  { n: "04", kicker: "Follow along", title: "Travel", desc: "Where I've been, where I'm headed, how I work on the road.", icon: "travel", cta: "Explore the map", href: "/routes/travel" },
  { n: "05", kicker: "Watch", title: "Videos", desc: "Documentary-style essays on YouTube.", icon: "videos", cta: "Coming soon" },
];

// Left, middle (featured), right.
const POSTCARDS = [
  { src: "/images/postcards/surf.jpg", alt: "Aidan holding a surfboard, looking out over the ocean", caption: "Checking the swell" },
  { src: "/images/postcards/sistine.jpg", alt: "Aidan smiling under the Sistine Chapel ceiling", caption: "Sistine Chapel · Rome" },
  { src: "/images/postcards/boat.jpg", alt: "Aidan leaning off a speeding boat between mountains", caption: "Out on the water" },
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
    label: "Resume",
    href: "/pdfs/resume.pdf",
    icon: (
      <svg {...svgProps}>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5" />
        <path d="M9 13h6M9 17h4" />
      </svg>
    ),
  },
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
    desktopOnly: true,
    href: STRAVA_URL,
    icon: (
      <svg {...svgProps}>
        <path d="M3 20l6-12 6 12" />
        <path d="M13 16l3 6 3-6" />
      </svg>
    ),
  },
];

// Links that open outside the Next.js router; http(s) and PDFs open in a new tab.
const opensNewTab = (href: string) => href.startsWith("http") || href.endsWith(".pdf");
const isExternal = (href: string) => opensNewTab(href) || href.startsWith("mailto:");

function SmartLink({ href, className, children, ...rest }: { href: string; className?: string; children: React.ReactNode; "aria-label"?: string }) {
  if (isExternal(href) || href.startsWith("#")) {
    const ext = opensNewTab(href);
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
        {/* Landscape crop on wide screens, the full portrait shot on phones */}
        <picture>
          <source media="(max-width: 640px)" srcSet="/hero-portrait.jpg" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hero.jpg"
            alt="The Matterhorn above an alpine lake under a blue summer sky"
            className="hero-img"
            fetchPriority="high"
          />
        </picture>
        <header className="wrap site-header">
          <Link href="/" className="wordmark">
            Aidan Lynde
          </Link>
          <nav aria-label="Main" className="main-nav">
            {NAV.map((n) =>
              n.href ? (
                <SmartLink key={n.label} href={n.href} className="navlink">
                  {n.label}
                </SmartLink>
              ) : (
                <span key={n.label} className="navlink is-soon" aria-disabled="true">
                  {n.label}
                  <sup>Soon</sup>
                </span>
              )
            )}
          </nav>
          <nav aria-label="Social" className="social-nav">
            {SOCIAL.map((s) => (
              <SmartLink
                key={s.label}
                href={s.href}
                className={`icon${"desktopOnly" in s && s.desktopOnly ? " desktop-only" : ""}`}
                aria-label={s.label}
              >
                {s.icon}
              </SmartLink>
            ))}
          </nav>
          <a href={CALENDLY_URL} target="_blank" rel="noopener noreferrer" className="mobile-cta">
            Book a call →
          </a>
        </header>

        <div className="wrap hero-copy">
          <div className="hero-text">
            <Link href="/routes/about" className="hello">
              <Image src="/images/avatar.jpg" alt="" width={34} height={34} priority />
              <span>Hi, I&apos;m Aidan</span>
              <span className="hello-arrow" aria-hidden="true">→</span>
            </Link>
            <h1>
              I&apos;m building a life worth writing home{" "}
              <span className="nowrap">
                about.
                <PixelMorph />
              </span>
            </h1>
            <p>
              I build products, see as much of the world as I can, and share what I learn along the way. Building
              something of your own? I&apos;d love to help.
            </p>
            <div className="hero-actions">
              <a href={CALENDLY_URL} target="_blank" rel="noopener noreferrer" className="btn">
                Book a free consultation →
              </a>
            </div>
          </div>
        </div>

        <div className="hero-foot">
          <div className="wrap">
            <span>
              Now in {NOW.location.split(",")[0]} · Next stop {NOW.nextStop.split(",")[0]}
            </span>
            <a href="#into" className="scroll-hint" aria-label="Scroll to the next section">
              <span className="scroll-word">Scroll</span>
              <span className="scroll-arrow" aria-hidden="true">
                <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 1.5v8.5M2.5 6.5 6 10l3.5-3.5" />
                </svg>
              </span>
            </a>
          </div>
        </div>
      </section>

      {/* ── How I work ── */}
      <section id="into" className="wrap how">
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
        <div className="how-copy">
          <span className="label">What I&apos;m into</span>
          <AnimatedHeadline />
          <p>
            Building products for commercial real estate is how I make a living. The adventures are what I&apos;m
            building toward, and everything I see out there finds its way back into the work.
          </p>
          <div className="how-links">
            <Link href="/routes/about">More about me →</Link>
            <Link href="/routes/travel">Where I&apos;ve been →</Link>
          </div>
        </div>
      </section>

      {/* ── Where to next ── */}
      <section className="wrap next">
        <div className="next-head">
          <h2>Where to next.</h2>
          <p>Hire me, use what I&apos;ve built, or follow along. Everything I make lives somewhere below.</p>
        </div>
        <nav aria-label="Where to go" className="routes">
          {ROUTES.map((r) => {
            const body = (
              <>
                <div className="route-head">
                  <span className="route-tile">
                    <PixelIcon name={r.icon} className="route-icon" />
                  </span>
                  {r.href ? <span className="arrow">↗</span> : <span className="soon">Soon</span>}
                </div>
                <div className="route-body">
                  <span className="route-kicker">
                    {r.n} · {r.kicker}
                  </span>
                  <span className="route-title">{r.title}</span>
                  <span className="route-desc">{r.desc}</span>
                </div>
                <span className="route-cta">
                  {r.cta}
                  {r.href && <span aria-hidden="true"> →</span>}
                </span>
              </>
            );
            const cls = `route${r.featured ? " is-featured" : ""}`;
            return r.href ? (
              <SmartLink key={r.title} href={r.href} className={cls}>
                {body}
              </SmartLink>
            ) : (
              <div key={r.title} className={`${cls} is-soon`} aria-disabled="true">
                {body}
              </div>
            );
          })}
        </nav>
      </section>

      {/* ── Postcards: a few photos from the road, leading into the newsletter ── */}
      <section className="wrap postcards" aria-label="Postcards from the road">
        {POSTCARDS.map((pc, i) => (
          <figure key={pc.src} className={`postcard pc-${i}`}>
            <div className="pc-photo">
              <Image src={pc.src} alt={pc.alt} fill sizes="(max-width: 640px) 45vw, 340px" />
            </div>
            <figcaption>
              <span>{pc.caption}</span>
              <span className="pc-no">No. {String(i + 1).padStart(2, "0")}</span>
            </figcaption>
          </figure>
        ))}
      </section>

      {/* ── Newsletter + terminal ── */}
      <section id="field-notes" className="wrap lower">
        <div className="nl">
          <span className="label">The newsletter</span>
          <h2>
            Keep up with <span className="green">the adventures.</span>
          </h2>
          <p>
            Stories from the road and what I&apos;m building, plus first access to exclusive drops, tools and
            products. Only when there&apos;s something worth sharing.
          </p>
          <NewsletterForm />
        </div>
        <NowTerminal status={NOW} bookUrl={CALENDLY_URL} />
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
