"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  src: string;
  poster: string;
  caption: string;
  /** Shown until the video's metadata loads, e.g. 12 for a 0:12 clip. */
  fallbackDuration: number;
  className?: string;
};

function fmt(t: number) {
  const s = Math.max(0, Math.floor(t || 0));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Muted, looping 9:16 clip that only loads and plays while it is near the viewport.
 * With prefers-reduced-motion it stays on the poster image.
 */
export default function LandingVideo({ src, poster, caption, fallbackDuration, className }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(fallbackDuration);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // React doesn't reliably set the muted attribute, and iOS won't autoplay without it.
    el.muted = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setActive(true);
          el.play().catch(() => {});
        } else {
          el.pause();
        }
      },
      { rootMargin: "200px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Start playback as soon as the source is attached.
  useEffect(() => {
    if (active) ref.current?.play().catch(() => {});
  }, [active]);

  return (
    <figure className={`clip ${className ?? ""}`}>
      <div className="clip-frame">
        <video
          ref={ref}
          src={active ? src : undefined}
          poster={poster}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => {
            const s = Math.floor(e.currentTarget.currentTime);
            setTime((prev) => (prev === s ? prev : s));
          }}
        />
      </div>
      <figcaption>
        <span>{caption}</span>
        <span className="clip-time">
          {fmt(time)} / {fmt(duration)}
        </span>
      </figcaption>
    </figure>
  );
}
