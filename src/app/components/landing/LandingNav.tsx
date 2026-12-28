"use client";

import Link from "next/link";
import { useState } from "react";

// Same links, order, sizes and positions as the site-wide nav (components/Layout.tsx),
// drawn in white so it sits on the hero photo.
const LINKS = [
  { label: "Consulting", href: "https://www.lynde-engineering.com/" },
  { label: "About", href: "/routes/about" },
  { label: "Projects", href: "/routes/projects" },
  { label: "Travel", href: "/routes/travel" },
  { label: "Tools", href: "/routes/tools" },
];

export default function LandingNav({ calendlyUrl }: { calendlyUrl: string }) {
  const [open, setOpen] = useState(false);

  return (
    <nav className="l-nav" aria-label="Main">
      <div className="l-nav-left">
        <Link href="/" className="l-home">
          Aidan Lynde
        </Link>
      </div>

      <button
        type="button"
        className={`l-burger${open ? " is-open" : ""}`}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="bar" />
        <span className="bar" />
        <span className="bar" />
      </button>

      <div className={`l-nav-right${open ? " open" : ""}`}>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="l-link" onClick={() => setOpen(false)}>
            {l.label}
          </Link>
        ))}
        <a href={calendlyUrl} target="_blank" rel="noopener noreferrer" className="l-cta">
          Free Consultation
        </a>
      </div>
    </nav>
  );
}
