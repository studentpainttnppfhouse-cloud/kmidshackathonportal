"use client";

import { useEffect, useState, type ReactNode } from "react";

const DATE_LINE = "11 December 2026, 09:09 (Bangkok time)";

function split(diff: number) {
  return [
    ["Days", Math.floor(diff / 86_400_000)],
    ["Hours", Math.floor((diff % 86_400_000) / 3_600_000)],
    ["Minutes", Math.floor((diff % 3_600_000) / 60_000)],
    ["Seconds", Math.floor((diff % 60_000) / 1000)],
  ] as const;
}

/**
 * Countdown to the moment registration opens. The target arrives as an ISO
 * string from the server component. The first render (server and client) shows
 * only the fixed date line; the ticking numbers start after mount, so the
 * markup always agrees and there is no hydration mismatch. Once the moment
 * passes, `openContent` (the register buttons) replaces the numbers.
 */
export function Countdown({ targetIso, openContent }: { targetIso: string; openContent?: ReactNode }) {
  const target = new Date(targetIso).getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const isOpen = now !== null && now >= target;

  if (isOpen) {
    return (
      <div className="kh-countdown" data-open="true">
        <p className="kh-countdown-label">Registration is open</p>
        {openContent}
      </div>
    );
  }

  const parts = now === null ? null : split(target - now);

  return (
    <div className="kh-countdown">
      <p className="kh-countdown-label">Registration opens in</p>
      <p className="kh-countdown-date">{DATE_LINE}</p>
      {parts ? (
        <>
          <ul className="kh-countdown-grid" aria-live="off">
            {parts.map(([label, value]) => (
              <li key={label}>
                <span className="kh-countdown-num">{String(value).padStart(2, "0")}</span>
                <span className="kh-countdown-unit">{label}</span>
              </li>
            ))}
          </ul>
          <p className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
            {`${parts[0][1]} days, ${parts[1][1]} hours, ${parts[2][1]} minutes until registration opens.`}
          </p>
        </>
      ) : null}
    </div>
  );
}
