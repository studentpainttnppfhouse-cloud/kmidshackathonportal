"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import "./hero-3d.css";
import { heroDisplay, heroHand, heroTypewriter } from "./hero-fonts";
import type { AnchorPx, SceneApi } from "./hero-scene";

// three.js loads only in the browser, after the overlay text has rendered.
const HeroScene = dynamic(() => import("./hero-scene"), { ssr: false });

const THEME = "MedTech & Digital Health";

const NOTES = [
  { text: "20 to 21 March 2027", tone: "gold" },
  { text: "599 THB per team", tone: "pink" },
  { text: "Grades 9 to 12", tone: "teal" },
  { text: "Round 1 online, final on-site", tone: "cream" },
] as const;

/** Label position relative to its target, as a fraction of the stage (x, y). */
const OFFSETS = {
  wide: [
    [0.05, -0.2],
    [0.03, -0.24],
    [-0.04, -0.2],
    [0.04, -0.19],
  ],
  narrow: [
    [0.0, -0.2],
    [0.1, -0.12],
    [-0.1, -0.1],
    [0.1, -0.2],
  ],
} as const;
/** When each note is on screen, in scroll progress. */
const NOTE_WINDOWS = [
  [0.2, 0.3, 0.52, 0.62],
  [0.18, 0.28, 0.5, 0.6],
  [0.22, 0.32, 0.54, 0.64],
  [0.26, 0.36, 0.56, 0.66],
] as const;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};

export type Hero3DFact = { label: string; value: string };

export function Hero3D({
  eyebrow,
  subtitle,
  facts,
  countdown,
}: {
  eyebrow: string;
  subtitle: string;
  facts: Hero3DFact[];
  /** The existing countdown, which swaps to the register buttons when registration opens. */
  countdown: ReactNode;
}) {
  const rootRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const typedRef = useRef<HTMLSpanElement>(null);
  const noteRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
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
    let typed = -1;

    const place = (anchors: AnchorPx[], p: number) => {
      const w = sticky.clientWidth;
      const h = sticky.clientHeight;
      const offsets = w < 700 ? OFFSETS.narrow : OFFSETS.wide;
      NOTES.forEach((_, i) => {
        const el = noteRefs.current[i];
        const path = pathRefs.current[i];
        const a = anchors[i];
        if (!el || !path || !a) return;
        const [fa, fb, fc, fd] = NOTE_WINDOWS[i];
        const o = smooth(fa, fb, p) * (1 - smooth(fc, fd, p));
        el.style.opacity = String(o);
        path.style.opacity = String(o);
        if (o <= 0.001) return;
        const hw = el.offsetWidth / 2;
        const hh = el.offsetHeight / 2;
        const lx = Math.min(w - hw - 10, Math.max(hw + 10, a.x + offsets[i][0] * w));
        const ly = Math.min(h - hh - 10, Math.max(hh + 70, a.y + offsets[i][1] * h));
        el.style.transform = `translate3d(${lx - hw}px, ${ly - hh}px, 0)`;
        // Hand-drawn arrow from the label edge to the object it points at.
        let dx = a.x - lx;
        let dy = a.y - ly;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;
        const exit = Math.min(hw / Math.max(Math.abs(dx), 0.001), hh / Math.max(Math.abs(dy), 0.001)) + 8;
        if (len < exit + 24) {
          path.setAttribute("d", "");
          return;
        }
        const sx = lx + dx * exit;
        const sy = ly + dy * exit;
        const ex = a.x - dx * 6;
        const ey = a.y - dy * 6;
        const cx = (sx + ex) / 2 - dy * len * 0.16;
        const cy = (sy + ey) / 2 + dx * len * 0.16;
        let tx = ex - cx;
        let ty = ey - cy;
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl;
        ty /= tl;
        const head = 11;
        const ang = 0.5;
        const rot = (vx: number, vy: number, r: number) => [vx * Math.cos(r) - vy * Math.sin(r), vx * Math.sin(r) + vy * Math.cos(r)];
        const [h1x, h1y] = rot(-tx, -ty, ang);
        const [h2x, h2y] = rot(-tx, -ty, -ang);
        path.setAttribute(
          "d",
          `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)} M${(ex + h1x * head).toFixed(1)} ${(ey + h1y * head).toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)} L${(ex + h2x * head).toFixed(1)} ${(ey + h2y * head).toFixed(1)}`,
        );
      });
    };

    const apply = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      let target = 0;
      if (!reduce.matches) {
        const rect = root.getBoundingClientRect();
        const total = Math.max(1, rect.height - sticky.offsetHeight);
        target = clamp01(-rect.top / total);
      }
      smoothed += (target - smoothed) * (1 - Math.exp(-dt * 7));
      if (Math.abs(target - smoothed) < 0.0005) smoothed = target;
      const p = smoothed;

      const title = smooth(0.02, 0.3, p);
      const end = smooth(0.8, 0.95, p);
      const s = root.style;
      s.setProperty("--title-o", String(1 - title));
      s.setProperty("--title-s", String(1 + title * 1.1));
      s.setProperty("--theme-o", String(1 - smooth(0.62, 0.78, p)));
      s.setProperty("--end-o", String(end));
      s.setProperty("--hint-o", String(1 - smooth(0, 0.05, p)));
      root.dataset.end = end > 0.02 ? "true" : "false";

      const count = Math.round(THEME.length * smooth(0.03, 0.24, p));
      if (count !== typed && typedRef.current) {
        typed = count;
        typedRef.current.textContent = THEME.slice(0, count);
      }

      const anchors = apiRef.current?.render(p, now / 1000);
      if (anchors) place(anchors, p);
    };

    const frame = (now: number) => {
      raf = 0;
      apply(now);
      if (visible && !document.hidden && !reduce.matches) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (reduce.matches) {
        // One still frame of the poster composition.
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

  const vars = {
    "--h3d-display": heroDisplay.style.fontFamily,
    "--h3d-type": heroTypewriter.style.fontFamily,
    "--h3d-hand": heroHand.style.fontFamily,
  } as CSSProperties;

  return (
    <section ref={rootRef} className="h3d" aria-label="Introduction" style={vars} data-end="false" data-fallback={failed}>
      <div className="h3d-sticky" ref={stickyRef}>
        <div className="h3d-stage">
          <div className="h3d-bg" aria-hidden="true" />
          {failed ? null : <HeroScene fonts={{ display: heroDisplay.style.fontFamily, mono: heroTypewriter.style.fontFamily }} onReady={onReady} onFail={onFail} />}

          <svg className="h3d-arrows" aria-hidden="true" focusable="false">
            {NOTES.map((n, i) => (
              <path key={n.text} ref={(el) => void (pathRefs.current[i] = el)} data-tone={n.tone} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </svg>
          <div className="h3d-notes" aria-hidden="true">
            {NOTES.map((n, i) => (
              <span key={n.text} ref={(el) => void (noteRefs.current[i] = el)} className="h3d-note" data-tone={n.tone}>
                {n.text}
              </span>
            ))}
          </div>

          <div className="h3d-intro">
            <h1 className="h3d-title">
              <span className="h3d-words">
                <span className="h3d-kmids">KMIDS</span>
                <span className="h3d-hack">HACK</span>
              </span>
              <span className="h3d-year">2027</span>
            </h1>
            <p className="h3d-theme">
              <span className="h3d-theme-full">{THEME}</span>
              <span className="h3d-theme-typed" aria-hidden="true">
                <span className="h3d-ghost">{THEME}</span>
                <span className="h3d-over">
                  <span ref={typedRef} />
                  <i className="h3d-caret" />
                </span>
              </span>
            </p>
          </div>
          <p className="h3d-hint" aria-hidden="true">
            scroll
          </p>
        </div>

        <div className="h3d-end">
          <div className="h3d-end-inner">
            {eyebrow ? <p className="h3d-kicker">{eyebrow}</p> : null}
            {countdown}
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
