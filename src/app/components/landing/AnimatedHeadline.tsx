"use client";

import { useEffect, useState } from "react";
import { PixelGlyph, type LifeIcon } from "./PixelMorph";

const PHRASES: { noun: string; rest: string; icon: LifeIcon }[] = [
  { noun: "build", rest: "products", icon: "laptop" },
  { noun: "explore", rest: "the world", icon: "plane" },
  { noun: "make", rest: "music", icon: "music" },
  { noun: "chase", rest: "new places", icon: "mountain" },
  { noun: "learn", rest: "new things", icon: "book" },
];

/** "I like to <verb> / <rest>" — the verb swaps in, the rest types out, then it cycles. */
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
      <span className="sr-only">I like to build products, explore the world, make music, chase new places and learn new things.</span>
      <span aria-hidden="true">
        I like to{" "}
        <span key={nounKey} className="noun-word">
          {PHRASES[idx].noun}
        </span>
        <br />
        <span className="nowrap">
          {/* The invisible copy reserves the full phrase's width, so the icon after it
              stays put while the words type out and only moves when the phrase changes. */}
          <span className="typed-rest">
            <span className="typed-ghost">{PHRASES[idx].rest}</span>
            <span className="typed-live">
              {rest}
              {caret && <span className="verb-caret" />}
            </span>
          </span>
          <PixelGlyph icon={PHRASES[idx].icon} tone="dark" className="build-glyph" />
        </span>
      </span>
    </h2>
  );
}
