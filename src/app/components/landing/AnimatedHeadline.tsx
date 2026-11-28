"use client";

import { useEffect, useState } from "react";

const PHRASES = [
  { noun: "Products", rest: "that scale" },
  { noun: "Automations", rest: "that actually work" },
  { noun: "Software", rest: "that ships" },
  { noun: "Systems", rest: "founders trust" },
];

/** "I build <noun> / <rest>" — the noun swaps in, the rest types out, then it cycles. */
export default function AnimatedHeadline() {
  const [idx, setIdx] = useState(0);
  const [nounKey, setNounKey] = useState(0);
  const [rest, setRest] = useState(PHRASES[0].rest);
  const [caret, setCaret] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let current = 0;
    const later = (fn: () => void, ms: number) => {
      timer = setTimeout(() => !cancelled && fn(), ms);
    };

    const type = (i: number) => {
      const full = PHRASES[i].rest;
      let n = 0;
      setCaret(true);
      const next = () => {
        n++;
        setRest(full.slice(0, n));
        if (n < full.length) later(next, 52);
        else later(swap, 2200);
      };
      later(next, 52);
    };

    const swap = () => {
      setRest("");
      setCaret(false);
      later(() => {
        current = (current + 1) % PHRASES.length;
        setIdx(current);
        setNounKey((k) => k + 1);
        later(() => type(current), 460);
      }, 80);
    };

    // The first phrase is server-rendered in full; hold it, then start cycling.
    later(swap, 2600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return (
    <h2 className="build-h">
      <span className="sr-only">I build products that scale, automations that actually work, software that ships, and systems founders trust.</span>
      <span aria-hidden="true">
        I build{" "}
        <span key={nounKey} className="noun-word">
          {PHRASES[idx].noun}
        </span>
        <br />
        <span className="typed-rest">
          {rest || "​"}
          {caret && <span className="verb-caret" />}
        </span>
      </span>
    </h2>
  );
}
