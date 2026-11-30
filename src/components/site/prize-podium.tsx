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

/** Confetti pieces, fixed so server and client markup always agree. */
const CONFETTI = Array.from({ length: 40 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  const colors = ["#e0457b", "#ffd95a", "#f6dc8c", "#d9b65a", "#3b55d9", "#2fc4b6", "#ffffff"];
  return {
    x: Math.round((r(1) - 0.5) * 520),
    up: Math.round(150 + r(2) * 190),
    fall: Math.round(40 + r(3) * 120),
    rot: Math.round((r(4) - 0.5) * 1080),
    delay: Math.round(r(5) * 160),
    w: Math.round(6 + r(6) * 7),
    h: Math.round(9 + r(7) * 9),
    color: colors[i % colors.length],
    round: i % 5 === 0,
  };
});

export function PrizePodium({ places, award }: { places: PodiumPrize[]; award: PodiumPrize | null }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>("done");
  const [burst, setBurst] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") return;

    setStage("idle");

    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

    const play = () => {
      setStage("rise");
      at(2300, () => setBurst(true));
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
      {burst ? (
        <div className="kh-confetti" aria-hidden="true">
          {CONFETTI.map((c, i) => (
            <i
              key={i}
              className="kh-conf"
              data-round={c.round}
              style={
                {
                  "--x": `${c.x}px`,
                  "--up": `${c.up}px`,
                  "--fall": `${c.fall}px`,
                  "--rot": `${c.rot}deg`,
                  "--d": `${c.delay}ms`,
                  width: c.w,
                  height: c.h,
                  background: c.color,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      ) : null}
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
