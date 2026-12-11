"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ThemeArt } from "@/components/site/home/theme-art";

export type CarouselSlide = { title: string; body: string; image?: ReactNode };

const DESKTOP_MS = 3000;
const PHONE_MS = 2000;

/**
 * Challenge areas as a slide carousel. One slide shows at a time. It moves on
 * by itself (every 3 s, every 2 s on phones) unless the visitor hovers or
 * focuses it, or prefers reduced motion. Dots and arrows always work.
 */
export function ThemesCarousel({ slides }: { slides: CarouselSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [phone, setPhone] = useState(false);
  const count = slides.length;
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const small = window.matchMedia("(max-width: 640px)");
    const sync = () => {
      setReduced(motion.matches);
      setPhone(small.matches);
    };
    sync();
    motion.addEventListener("change", sync);
    small.addEventListener("change", sync);
    return () => {
      motion.removeEventListener("change", sync);
      small.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    if (count < 2 || paused || reduced) return;
    const t = window.setTimeout(() => setIndex((i) => (i + 1) % count), phone ? PHONE_MS : DESKTOP_MS);
    return () => window.clearTimeout(t);
  }, [index, count, paused, reduced, phone]);

  const go = useCallback((n: number) => setIndex(((n % count) + count) % count), [count]);

  if (count === 0) return null;

  return (
    <div
      ref={rootRef}
      className="kh-car"
      role="group"
      aria-roledescription="carousel"
      aria-label="Challenge areas"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(index - 1);
        if (e.key === "ArrowRight") go(index + 1);
      }}
    >
      <div className="kh-car-stage" aria-live={paused || reduced ? "polite" : "off"}>
        {slides.map((slide, i) => (
          <article
            key={i}
            className="kh-car-slide"
            data-active={i === index ? "true" : undefined}
            aria-hidden={i === index ? undefined : true}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}`}
            inert={i === index ? undefined : true}
          >
            <div className="kh-car-art">{slide.image ?? <ThemeArt index={i} />}</div>
            <div className="kh-car-text">
              <p className="kh-car-count">{String(i + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}</p>
              <h3>{slide.title}</h3>
              <p className="kh-car-body">{slide.body}</p>
            </div>
          </article>
        ))}
      </div>
      {count > 1 ? (
        <div className="kh-car-nav">
          <button type="button" className="kh-car-arrow" aria-label="Previous challenge area" onClick={() => go(index - 1)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <div className="kh-car-dots">
            {slides.map((s, i) => (
              <button
                key={i}
                type="button"
                className="kh-car-dot"
                aria-label={`Show ${s.title}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
              />
            ))}
          </div>
          <button type="button" className="kh-car-arrow" aria-label="Next challenge area" onClick={() => go(index + 1)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      ) : null}
    </div>
  );
}
