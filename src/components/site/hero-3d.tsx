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
  "599 THB per team",
  "Round 1 online",
  "Final on-site at KMIDS",
  "Event: 20 to 21 March 2027",
  "Registration: 11 December 2026 to 14 February 2027",
  "Total prize: XX,XXX+ THB",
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
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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

export function Hero3D({
  eyebrow,
  subtitle,
  facts,
  countdown,
  registerHref,
}: {
  eyebrow: string;
  subtitle: string;
  facts: Hero3DFact[];
  /** The registration countdown. */
  countdown: ReactNode;
  registerHref: string;
}) {
  const rootRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<SceneApi | null>(null);
  const kickRef = useRef<() => void>(() => {});
  const [failed, setFailed] = useState(false);

  const onReady = useCallback((api: SceneApi) => {
    apiRef.current = api;
    kickRef.current();
  }, []);
  const onFail = useCallback(() => setFailed(true), []);

  useEffect(() => {
    const root = rootRef.current;
    const sticky = stickyRef.current;
    if (!root || !sticky) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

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
    <section ref={rootRef} className="h3d" aria-label="Introduction" style={fontVars as CSSProperties} data-end="false" data-fallback={failed}>
      <div className="h3d-sticky" ref={stickyRef}>
        <div className="h3d-stage">
          <div className="h3d-bg" aria-hidden="true" />
          {failed ? null : <HeroScene fonts={FONT_STACK} onReady={onReady} onFail={onFail} />}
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
          <div className="h3d-end-inner">
            {eyebrow ? <p className="h3d-kicker">{eyebrow}</p> : null}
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
            {facts.length > 0 ? (
              <dl className="h3d-facts">
                {facts.map((fact, i) => (
                  <div key={i}>
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {subtitle ? <p className="h3d-sub">{subtitle}</p> : null}
          </div>
        </div>
      </div>
    </section>
  );
}
