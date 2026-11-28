"use client";

import { Fragment, useEffect, useRef, useState } from "react";

export type NowStatus = {
  location: string;
  nextStop: string;
  building: string;
  slots: number;
  timeZone: string; // IANA zone for the live clock, e.g. "America/Chicago"
};

const LYNDE = [
  " _   __   ___   _______ _____ ",
  "| |  \\ \\ / / \\ | |  _  \\  ___|",
  "| |   \\ V /|  \\| | | | | |__  ",
  "| |    \\ / | . ` | | | |  __| ",
  "| |____| | | |\\  | |/ /| |___ ",
  "\\_____/\\_/ \\_| \\_/___/ \\____/ ",
];
const ENGINEERING = [
  " _____ _   _ _____ _____ _   _  _____ ___________ _____ _   _ _____ ",
  "|  ___| \\ | |  __ \\_   _| \\ | ||  ___|  ___| ___ \\_   _| \\ | |  __ \\",
  "| |__ |  \\| | |  \\/ | | |  \\| || |__ | |__ | |_/ / | | |  \\| | |  \\/",
  "|  __|| . ` | | __  | | | . ` ||  __||  __||    /  | | | . ` | | __ ",
  "| |___| |\\  | |_\\ \\_| |_| |\\  || |___| |___| |\\ \\ _| |_| |\\  | |_\\ \\",
  "\\____/\\_| \\_/\\____/\\___/\\_| \\_/\\____/\\____/\\_| \\_|\\___/\\_| \\_/\\____/",
];

const SHIPPED = [
  { name: "palleto", what: "AI mood-board app", note: "live on the App Store" },
  { name: "peanuts", what: "litigation intel platform", note: "LLM pipeline" },
  { name: "slush", what: "P2P payments", note: "Stripe Connect" },
];

function useClock(timeZone: string) {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZoneName: "short",
    });
    const tick = () => setNow(fmt.format(new Date()));
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [timeZone]);
  return now;
}

export default function NowTerminal({ status, bookUrl }: { status: NowStatus; bookUrl: string }) {
  const clock = useClock(status.timeZone);

  // Each entry is one revealable line; all lines are always laid out so nothing jumps.
  const lines: React.ReactNode[] = [
    <Fragment key="prompt">
      <span className="t-green">aidan@lynde-engineering</span> <span className="t-dim">~/now $</span>{" "}
      <span className="t-white">status --live</span>
    </Fragment>,
    <pre key="art-lynde" className="t-art">{LYNDE.join("\n")}</pre>,
    <pre key="art-engineering" className="t-art">{ENGINEERING.join("\n")}</pre>,
    <div key="location" className="t-kv">
      <span className="t-green">✓</span>
      <span className="t-key">location</span>
      <span>{status.location}</span>
    </div>,
    <div key="next" className="t-kv">
      <span className="t-blue">→</span>
      <span className="t-key">next stop</span>
      <span>{status.nextStop}</span>
    </div>,
    <div key="building" className="t-kv">
      <span className="t-amber">▲</span>
      <span className="t-key">building</span>
      <span>{status.building}</span>
    </div>,
    <div key="consulting" className="t-kv">
      <span className="t-green">✓</span>
      <span className="t-key">consulting</span>
      <span>
        <span className="t-slots" aria-hidden="true">
          {Array.from({ length: 4 }, (_, i) => (
            <i key={i} className={i < status.slots ? "on" : ""} />
          ))}
        </span>
        {status.slots} slots open
      </span>
    </div>,
    <div key="rule" className="t-rule">── recently shipped ──────────────</div>,
    ...SHIPPED.map((s) => (
      <div className="t-kv" key={s.name}>
        <span className="t-green">✓</span>
        <span className="t-key t-white">{s.name}</span>
        <span className="t-dim">
          {s.what} · {s.note}
        </span>
      </div>
    )),
    <div key="open" className="t-dim">↳ open for new work · remote or wherever I am · replies within 24h</div>,
    <Fragment key="book">
      <span className="t-green">lynde-engineering »</span>{" "}
      <a href={bookUrl} target="_blank" rel="noopener noreferrer" className="t-link">
        book --free-call
      </a>
      <span className="t-cursor" />
    </Fragment>,
  ];

  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(lines.length);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShown(0);
    let timer: ReturnType<typeof setTimeout>;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        let i = 0;
        const tick = () => {
          i++;
          setShown(i);
          if (i < lines.length) timer = setTimeout(tick, i < 3 ? 260 : 140);
        };
        timer = setTimeout(tick, 250);
      },
      { threshold: 0.3 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
    // lines.length is fixed for the life of the component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="term" ref={ref} role="region" aria-label="What I'm up to now">
      <div className="term-bar">
        <span className="dot r" />
        <span className="dot y" />
        <span className="dot g" />
        <span className="term-title">~/lynde-engineering — zsh</span>
        <span className="term-clock">{clock ?? "\u00a0"}</span>
      </div>
      <div className="term-body">
        {lines.map((l, i) => (
          <div key={i} className={`t-line ${i < shown ? "in" : ""}`}>
            {l}
          </div>
        ))}
      </div>
      <div className="term-status">
        <span>
          <span className="t-live" /> online
        </span>
        <span>main</span>
        <span className="t-hide-sm">utf-8</span>
        <span className="term-status-right">{status.location}</span>
      </div>
    </div>
  );
}
