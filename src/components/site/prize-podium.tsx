"use client";

import { useEffect, useRef, useState } from "react";

export type PodiumPrize = { title: string; value: string; body: string };

/**
 * The prize podium, built from real 3D boxes (top, front and side faces under
 * CSS perspective). Three steps: 1st in the middle, 2nd on the left and 3rd on
 * the right. Server markup is the finished state, so it reads with no
 * JavaScript. In the browser (unless the visitor prefers reduced motion) the
 * blocks stand up slowly in 3D when the podium scrolls into view, 3rd first and
 * 1st last, then sway gently from side to side.
 */
type Stage = "idle" | "show";

const ORDINAL = ["1ST", "2ND", "3RD"];
/** Left to right on screen: 2nd, 1st, 3rd. */
const ORDER = [1, 0, 2];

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
      { threshold: 0.25 },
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
