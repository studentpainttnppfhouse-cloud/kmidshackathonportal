"use client";

import { useEffect, useState, type ReactNode } from "react";

const TIME_LINE = "09:09 Bangkok time";

/** "11 DEC 2026", always in Bangkok time so the server and the browser agree. */
function dateText(targetIso: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" })
    .format(new Date(targetIso))
    .toUpperCase();
}

function split(diff: number) {
  const d = Math.max(0, diff);
  return [
    ["Days", Math.floor(d / 86_400_000)],
    ["Hours", Math.floor((d % 86_400_000) / 3_600_000)],
    ["Mins", Math.floor((d % 3_600_000) / 60_000)],
  ] as const;
}

/**
 * Countdown to the moment registration opens. The target arrives as an ISO
 * string from the server component. The first render (server and client) shows
 * only the fixed date; the ticking numbers start after mount, so the markup
 * always agrees and there is no hydration mismatch. Once the moment passes,
 * `openContent` (the register buttons) replaces the numbers.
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
        <p className="kh-cd-label">Registration is open</p>
        {openContent}
      </div>
    );
  }

  const parts = now === null ? null : split(target - now);

  return (
    <div className="kh-countdown">
      <p className="kh-cd-label">Registration opens</p>
      <p className="kh-cd-date">
        <time dateTime={targetIso}>{dateText(targetIso)}</time>
        <span className="kh-cd-time">{TIME_LINE}</span>
      </p>
      {parts ? (
        <>
          <ul className="kh-cd-nums" aria-hidden="true">
            {parts.map(([label, value]) => (
              <li key={label}>
                <span className="kh-cd-num">{String(value).padStart(2, "0")}</span>
                <span className="kh-cd-unit">{label}</span>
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
