"use client";

import { useEffect, useRef, useState } from "react";

export type PodiumPrize = { title: string; value: string; body: string };

/**
 * The prize podium. Server markup shows the finished state, so it reads with
 * no JavaScript. In the browser (and unless the visitor prefers reduced
 * motion) it resets to "idle" and plays once when scrolled into view:
 * bars rise 3rd, 2nd, 1st, the amounts count up, 2nd and 3rd fade to grey,
 * 1st lights up, and the Start-Up award appears last.
 */
type Stage = "idle" | "rise" | "dim" | "lit" | "award" | "done";

/** The number inside "7,500 THB", and what surrounds it. */
function parseValue(value: string) {
  const m = value.match(/^(\D*)([\d,]+)(.*)$/);
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, ""));
  return Number.isFinite(n) ? { pre: m[1], n, post: m[3] } : null;
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

const ORDINAL = ["1ST", "2ND", "3RD"];
/** Podium order on screen: 2nd, 1st, 3rd. */
const ORDER = [1, 0, 2];

export function PrizePodium({ places, award }: { places: PodiumPrize[]; award: PodiumPrize | null }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>("done");
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") return;

    setStage("idle");
    setProgress(0);

    const timers: number[] = [];
    let raf = 0;
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

    const play = () => {
      setStage("rise");
      const t0 = performance.now();
      const COUNT_MS = 1700;
      const tick = (now: number) => {
        const k = Math.min(1, (now - t0) / COUNT_MS);
        setProgress(1 - Math.pow(1 - k, 3));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      at(2100, () => setStage("dim"));
      at(3000, () => setStage("lit"));
      at(3900, () => setStage("award"));
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        play();
      },
      { threshold: 0.35 },
    );
    io.observe(root);

    return () => {
      io.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const shown = (value: string) => {
    const p = parseValue(value);
    if (!p) return value;
    return `${p.pre}${fmt(p.n * progress)}${p.post}`;
  };

  return (
    <div ref={rootRef} className="kh-podium" data-stage={stage}>
      <ol className="kh-podium-places">
        {ORDER.map((idx) => {
          const prize = places[idx];
          if (!prize) return null;
          const p = parseValue(prize.value);
          return (
            <li key={idx} className="kh-pod" data-rank={idx + 1}>
              <p className="kh-pod-value">
                <span className="kh-pod-amount" aria-hidden="true">
                  {p ? `${p.pre}${fmt(p.n * progress)}` : prize.value}
                </span>
                {p ? <span className="kh-pod-cur" aria-hidden="true">{p.post.trim()}</span> : null}
                <span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
                  {prize.value}
                </span>
              </p>
              <div className="kh-pod-bar">
                <span className="kh-pod-rank">{ORDINAL[idx] ?? prize.title}</span>
                <span className="kh-pod-name">{prize.title}</span>
              </div>
              {prize.body ? <p className="kh-pod-body">{prize.body}</p> : null}
            </li>
          );
        })}
      </ol>
      {award ? (
        <div className="kh-award">
          <span className="kh-award-star" aria-hidden="true" />
          <div className="kh-award-text">
            <h3>{award.title}</h3>
            {award.body ? <p>{award.body}</p> : null}
          </div>
          <p className="kh-award-value">
            <span aria-hidden="true">{shown(award.value)}</span>
            <span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
              {award.value}
            </span>
          </p>
        </div>
      ) : null}
    </div>
  );
}
