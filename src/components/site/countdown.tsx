"use client";

import { useEffect, useState, type ReactNode } from "react";

const TIME_LINE = "09:09 Bangkok time";
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** "11 DEC 2026", always in Bangkok time so the server and the browser agree. */
function dateText(targetIso: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" })
    .format(new Date(targetIso))
    .toUpperCase();
}

/** "11 Dec 2026" and "09:09", both pinned to Bangkok time. */
function whenParts(targetIso: string) {
  const d = new Date(targetIso);
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" }).format(d);
  return { date, time };
}

function split(diff: number) {
  const d = Math.max(0, diff);
  return [
    ["Days", Math.floor(d / 86_400_000)],
    ["Hours", Math.floor((d % 86_400_000) / 3_600_000)],
    ["Mins", Math.floor((d % 3_600_000) / 60_000)],
  ] as const;
}

function splitFull(diff: number) {
  const d = Math.max(0, diff);
  return [
    ["Days", Math.floor(d / 86_400_000)],
    ["Hours", Math.floor((d % 86_400_000) / 3_600_000)],
    ["Mins", Math.floor((d % 3_600_000) / 60_000)],
    ["Secs", Math.floor((d % 60_000) / 1000)],
  ] as const;
}

/**
 * One slot-machine reel: ten numbers on a drum. The drum takes the
 * shortest way to the next number (one notch for a countdown tick). The turn is a CSS transition
 * (switched off for reduced motion in the stylesheet).
 */
function Reel({ value }: { value: number }) {
  const [st, setSt] = useState({ prev: value, turns: value });
  if (st.prev !== value) {
    setSt({ prev: value, turns: st.turns + (((value - st.prev + 15) % 10) - 5) });
  }
  return (
    <span className="hr-reel" aria-hidden="true">
      <span className="hr-drum" style={{ ["--turns" as string]: st.turns }}>
        {DIGITS.map((n) => (
          <span key={n} className="hr-face" style={{ ["--i" as string]: n }}>
            {n}
          </span>
        ))}
      </span>
    </span>
  );
}

function Group({ label, value, width, tone }: { label: string; value: number; width: number; tone: "pink" | "teal" }) {
  const text = String(value).padStart(width, "0");
  return (
    <li className="hr-group" data-tone={tone}>
      <span className="hr-frame">
        {text.split("").map((ch, i) => (
          <Reel key={i} value={Number(ch)} />
        ))}
      </span>
      <span className="hr-unit">{label}</span>
    </li>
  );
}

/**
 * Countdown to the moment registration opens. The target arrives as an ISO
 * string from the server component. The first render (server and client) shows
 * only the fixed date; the ticking numbers start after mount, so the markup
 * always agrees and there is no hydration mismatch. Once the moment passes,
 * `openContent` (the register buttons) replaces the numbers.
 *
 * `variant="reel"` is the hero version: slot-machine reels, then one line with
 * the opening date and time.
 */
export function Countdown({
  targetIso,
  openContent,
  variant = "plain",
}: {
  targetIso: string;
  openContent?: ReactNode;
  variant?: "plain" | "reel";
}) {
  const target = new Date(targetIso).getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const isOpen = now !== null && now >= target;

  if (variant === "reel") {
    const diff = now === null ? 0 : target - now;
    const parts = splitFull(diff);
    const { date, time } = whenParts(targetIso);
    return (
      <div className="hr-countdown" data-open={isOpen} data-ready={now !== null}>
        <p className="hr-when">
          <span className="hr-when-l">Registration opens</span>
          <span className="hr-when-v">
            <time dateTime={targetIso}>{date}</time>
            <i aria-hidden="true">·</i>
            <span>{time}</span>
            <small>Bangkok</small>
          </span>
        </p>
        {isOpen ? (
          <p className="hr-open">Registration is open</p>
        ) : (
          <>
            <ul className="hr-reels">
              {parts.map(([label, value], i) => (
                <Group key={label} label={label} value={value} width={label === "Days" ? Math.max(2, String(value).length) : 2} tone={i === 3 ? "teal" : "pink"} />
              ))}
            </ul>
            <p className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
              {now === null
                ? "Registration countdown."
                : `${parts[0][1]} days, ${parts[1][1]} hours, ${parts[2][1]} minutes until registration opens.`}
            </p>
          </>
        )}
      </div>
    );
  }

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
