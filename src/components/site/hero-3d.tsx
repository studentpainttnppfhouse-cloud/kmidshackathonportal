"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import "./hero-3d.css";
import { FONT_STACK, fontVars } from "./hero-fonts";
import type { SceneApi } from "./hero-scene";

// three.js loads only in the browser, after the overlay text has rendered.
const HeroScene = dynamic(() => import("./hero-scene"), { ssr: false });

const THEME = "MedTech & Digital Health";
/** Real text for what the machine screens show while scrolling. */
const SCREEN_FACTS = [
  "Grades 9 to 12",
  "599 THB per external team",
  "Round 1 online",
  "Final on-site at KMIDS",
  "Event: 20 to 21 March 2027",
  "Registration: 11 December 2026 to 14 February 2027",
  "Prizes: announced soon",
];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** Subtle animated film grain: a few tiles of noise made once, cycled as a repeating background. */
function Grain() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = 200;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const frames: string[] = [];
    const img = ctx.createImageData(size, size);
    for (let f = 0; f < 5; f++) {
      for (let i = 0; i < size * size; i++) {
        const v = (Math.random() * 255) | 0;
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      frames.push(`url(${c.toDataURL("image/png")})`);
    }
    let k = 0;
    el.style.backgroundImage = frames[0];
    if (window.matchMedia("(prefers-reduced-motion: reduce), (max-width: 700px)").matches) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      k = (k + 1) % frames.length;
      el.style.backgroundImage = frames[k];
    }, 90);
    return () => window.clearInterval(id);
  }, []);
  return <div ref={ref} className="h3d-grain" aria-hidden="true" />;
}

export type Hero3DFact = { label: string; value: string };

/** The first fact whose label matches, e.g. "Final" or "Where". */
function factValue(facts: Hero3DFact[] | undefined, label: RegExp): string | null {
  return facts?.find((f) => label.test(f.label))?.value ?? null;
}

export function Hero3D({
  facts,
  countdown,
  registerHref,
}: {
  /** Kept for the content model; the end panel now shows a fixed, minimal set. */
  eyebrow?: string;
  subtitle?: string;
  facts?: Hero3DFact[];
  /** The registration countdown. */
  countdown: ReactNode;
  registerHref: string;
}) {
  const rootRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<SceneApi | null>(null);
  const kickRef = useRef<() => void>(() => {});
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  // Date and place come from the hero facts in the site content.
  const when = factValue(facts, /final|date|when/i);
  const where = factValue(facts, /where|place|venue/i);

  const onReady = useCallback((api: SceneApi) => {
    apiRef.current = api;
    setReady(true);
    kickRef.current();
  }, []);
  const onFail = useCallback(() => setFailed(true), []);

  useEffect(() => {
    const root = rootRef.current;
    const sticky = stickyRef.current;
    if (!root || !sticky) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce), (max-width: 700px)");

    let raf = 0;
    let visible = true;
    let smoothed = 0;
    let last = 0;

    const apply = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      let target = 0;
      if (!reduce.matches) {
        const rect = root.getBoundingClientRect();
        const total = Math.max(1, rect.height - sticky.offsetHeight);
        target = clamp01(-rect.top / total);
      }
      smoothed += (target - smoothed) * (1 - Math.exp(-dt * 8));
      if (Math.abs(target - smoothed) < 0.0005) smoothed = target;
      const p = smoothed;

      const title = smooth(0.03, 0.2, p);
      const theme = smooth(0.0, 0.08, p);
      const end = smooth(0.8, 0.88, p);
      const endText = smooth(0.88, 0.96, p);
      const s = root.style;
      s.setProperty("--title-o", String(1 - title));
      s.setProperty("--title-y", `${(-title * 18).toFixed(2)}vh`);
      s.setProperty("--title-s", String(1 - title * 0.12));
      s.setProperty("--theme-o", String(1 - theme));
      s.setProperty("--theme-y", `${(-theme * 40).toFixed(1)}px`);
      s.setProperty("--end-o", String(end));
      s.setProperty("--end-t", String(endText));
      s.setProperty("--hint-o", String(1 - smooth(0, 0.04, p)));
      root.dataset.end = end > 0.02 ? "true" : "false";
      // The first-screen Register button is only clickable while it is visible.
      root.dataset.top = theme < 0.5 ? "true" : "false";

      apiRef.current?.render(p, now / 1000);
    };

    const frame = (now: number) => {
      raf = 0;
      apply(now);
      if (visible && !document.hidden && !reduce.matches) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (reduce.matches) {
        requestAnimationFrame((now) => apply(now));
        return;
      }
      if (!raf && visible && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    kickRef.current = kick;

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) kick();
      },
      { threshold: 0 },
    );
    io.observe(root);
    const onVisibility = () => {
      if (!document.hidden) kick();
    };
    const onMotion = () => {
      smoothed = 0;
      kick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    reduce.addEventListener("change", onMotion);
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick, { passive: true });
    kick();

    return () => {
      kickRef.current = () => {};
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reduce.removeEventListener("change", onMotion);
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
    };
  }, []);

  return (
    <section ref={rootRef} className="h3d" aria-label="Introduction" style={fontVars as CSSProperties} data-end="false" data-top="true" data-fallback={failed} data-ready={ready || failed}>
      <div className="h3d-sticky" ref={stickyRef}>
        <div className="h3d-stage">
          <div className="h3d-bg" aria-hidden="true" />
          {failed ? null : <HeroScene fonts={FONT_STACK} onReady={onReady} onFail={onFail} />}
          <div className="h3d-loading" role="status" aria-live="polite">
            <span className="h3d-spinner" aria-hidden="true" />
            <span>{ready || failed ? "" : "Loading 3D"}</span>
          </div>
          <div className="h3d-vignette" aria-hidden="true" />
          <Grain />

          <div className="h3d-intro">
            <h1 className="h3d-title">
              <span className="h3d-kmids">KMIDS</span>{" "}
              <span className="h3d-hack">HACK</span>{" "}
              <span className="h3d-year">
                2027
              </span>
            </h1>
            <p className="h3d-theme">{THEME}</p>
            <div className="h3d-first">
              {when || where ? (
                <p className="h3d-meta">
                  {when ? <strong>{when}</strong> : null}
                  {where ? <span>{where}</span> : null}
                </p>
              ) : null}
              <a className="h3d-cta h3d-cta--first" href={registerHref}>
                Register your team
              </a>
            </div>
          </div>
          <ul className="h3d-sr">
            {SCREEN_FACTS.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <div className="h3d-hint" aria-hidden="true">
            <span className="h3d-mouse" />
            <span>Scroll</span>
          </div>
        </div>

        <div className="h3d-end">
          <svg className="h3d-end-shapes" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" strokeWidth="2">
            <circle cx="140" cy="150" r="70" stroke="#e8568f" />
            <path d="M1040 90 1110 210H970Z" stroke="#efe6d2" />
            <rect x="1010" y="560" width="130" height="130" stroke="#e8568f" />
            <circle cx="1090" cy="420" r="26" stroke="#efe6d2" />
            <path d="M90 640 150 740H30Z" stroke="#efe6d2" />
            <rect x="200" y="470" width="54" height="54" stroke="#e8568f" />
          </svg>
          <div className="h3d-end-inner">
            <h2 className="h3d-end-title">
              Build what <em>health</em> needs next.
            </h2>
            {countdown}
            <a className="h3d-cta" href={registerHref}>
              Register your team
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </a>
            <ul className="h3d-chips">
              <li>
                <i className="h3d-sh h3d-sh-o" aria-hidden="true" />
                Final 20 to 21 Mar 2027
              </li>
              <li>
                <i className="h3d-sh h3d-sh-t" aria-hidden="true" />
                Teams of 2 to 4
              </li>
              <li>
                <i className="h3d-sh h3d-sh-s" aria-hidden="true" />
                KMIDS Bangkok
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
