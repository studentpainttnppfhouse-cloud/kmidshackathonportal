"use client";

import { useEffect, useRef, useState } from "react";

export type PodiumPrize = { title: string; value: string; body: string };

/**
 * The prize podium, built from real 3D boxes (top, front and side faces under
 * CSS perspective). Five steps: 1st in the middle, then 2nd, 3rd, 4th and 5th
 * stepping down to each side. Server markup is the finished state, so it reads
 * with no JavaScript. In the browser (unless the visitor prefers reduced
 * motion) everything starts hidden and appears together, once, when it
 * scrolls into view. Nothing is staggered.
 */
type Stage = "idle" | "show";

const ORDINAL = ["1ST", "2ND", "3RD", "4TH", "5TH"];
/** Left to right on screen: 4th, 2nd, 1st, 3rd, 5th. */
const ORDER = [3, 1, 0, 2, 4];

export function PrizePodium({ places, award }: { places: PodiumPrize[]; award: PodiumPrize | null }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>("show");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") return;
    setStage("idle");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        // One frame later so the idle state paints first, then everything moves together.
        requestAnimationFrame(() => requestAnimationFrame(() => setStage("show")));
      },
      { threshold: 0.3 },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  const tba = (v: string | undefined) => !v || /^tba$/i.test(v.trim());
  const allTba = ORDER.every((idx) => tba(places[idx]?.value));

  return (
    <div ref={rootRef} className="kh-podium" data-stage={stage}>
      {allTba ? <p className="kh-pod-soon">Prizes announced soon</p> : null}
      <ol className="kh-podium-places">
        {ORDER.map((idx) => {
          const prize = places[idx] ?? { title: ORDINAL[idx], value: "TBA", body: "" };
          return (
            <li key={idx} className="kh-pod" data-rank={idx + 1}>
              {tba(prize.value) ? null : <p className="kh-pod-value">{prize.value}</p>}
              <div className="kh-blk" role="img" aria-label={`${ORDINAL[idx]} place`}>
                <span className="kh-blk-face kh-blk-front">
                  <span className="kh-pod-rank">{ORDINAL[idx]}</span>
                </span>
                <span className="kh-blk-face kh-blk-top" />
                <span className="kh-blk-face kh-blk-side" />
              </div>
              <span className="kh-pod-name">{prize.title}</span>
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
          <p className="kh-award-value">{tba(award.value) ? "Announced soon" : award.value}</p>
        </div>
      ) : null}
    </div>
  );
}
