"use client";

import { useEffect, useRef, useState } from "react";

export type PodiumPrize = { title: string; value: string; body: string };

/**
 * The prize podium. Server markup shows the finished state, so it reads with
 * no JavaScript. In the browser (and unless the visitor prefers reduced
 * motion) it resets to "idle" and plays once when scrolled into view:
 * bars rise 3rd, 2nd, 1st, the amounts appear, 2nd and 3rd fade to grey,
 * 1st lights up, and the Start-Up award appears last.
 */
type Stage = "idle" | "rise" | "dim" | "lit" | "award" | "done";

/** Amounts are not public yet: every place shows a glitching XXXX. */
function Redacted() {
  return (
    <>
      <span className="kh-glitch" data-text="XXXX" aria-hidden="true">
        XXXX
      </span>
      <span className="kh-sr-only">Amount to be announced</span>
    </>
  );
}

const ORDINAL = ["1ST", "2ND", "3RD"];
/** Podium order on screen: 2nd, 1st, 3rd. */
const ORDER = [1, 0, 2];

export function PrizePodium({ places, award }: { places: PodiumPrize[]; award: PodiumPrize | null }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>("done");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") return;

    setStage("idle");

    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

    const play = () => {
      setStage("rise");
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
    };
  }, []);

  return (
    <div ref={rootRef} className="kh-podium" data-stage={stage}>
      <ol className="kh-podium-places">
        {ORDER.map((idx) => {
          const prize = places[idx];
          if (!prize) return null;
          return (
            <li key={idx} className="kh-pod" data-rank={idx + 1}>
              <p className="kh-pod-value">
                <Redacted />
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
            <Redacted />
          </p>
        </div>
      ) : null}
    </div>
  );
}
