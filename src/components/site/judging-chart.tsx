"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type Criterion = { title: string; body: string };

/** "Novelty & Innovation (30%)" -> { name: "Novelty & Innovation", weight: 30 }. */
function split(title: string): { name: string; weight: number | null } {
  const m = /^(.*?)\s*\((\d{1,3})\s*%\)\s*$/.exec(title.trim());
  return m ? { name: m[1], weight: Number(m[2]) } : { name: title, weight: null };
}

/** Pink to beige, taken from the site palette (--kh-pink to --kh-cream). */
const FROM = [0xe0, 0x45, 0x7b];
const TO = [0xef, 0xe6, 0xd2];
function shade(i: number, n: number): string {
  const t = n <= 1 ? 0 : i / (n - 1);
  const c = FROM.map((f, k) => Math.round(f + (TO[k] - f) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** A small line icon picked from the criterion's name. */
function Icon({ name }: { name: string }) {
  const n = name.toLowerCase();
  let path: ReactNode;
  if (/novel|innovat|idea|creativ/.test(n)) {
    path = (
      <>
        <path d="M9 18h6M10 21h4" {...stroke} />
        <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" {...stroke} />
      </>
    );
  } else if (/business|commerc|viab|market/.test(n)) {
    path = (
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" {...stroke} />
        <path d="m4 8 6-4 6 6 5-4" {...stroke} />
      </>
    );
  } else if (/impact|effect|health|social/.test(n)) {
    path = <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" {...stroke} />;
  } else if (/tech|engineer|build|prototype/.test(n)) {
    path = (
      <>
        <rect x="7" y="7" width="10" height="10" rx="1.5" {...stroke} />
        <path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" {...stroke} />
      </>
    );
  } else if (/present|pitch|communic/.test(n)) {
    path = (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" {...stroke} />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" {...stroke} />
      </>
    );
  } else {
    path = <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" {...stroke} />;
  }
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false">
      {path}
    </svg>
  );
}

/**
 * Judging criteria as an interactive bar chart. Bar height is the weight.
 * Unselected bars stay narrow; the selected one widens and shows what judges
 * look for. Works as a tab list: click a bar, or use the arrow keys, Home and End.
 */
export function JudgingChart({ items }: { items: Criterion[] }) {
  const [selected, setSelected] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const parsed = items.map((item) => ({ ...item, ...split(item.title) }));
  const max = Math.max(1, ...parsed.map((p) => p.weight ?? 0));

  const go = (i: number) => {
    const next = (i + items.length) % items.length;
    setSelected(next);
    refs.current[next]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const map: Record<string, () => void> = {
      ArrowRight: () => go(i + 1),
      ArrowDown: () => go(i + 1),
      ArrowLeft: () => go(i - 1),
      ArrowUp: () => go(i - 1),
      Home: () => go(0),
      End: () => go(items.length - 1),
    };
    const fn = map[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };

  const current = parsed[selected];

  return (
    <div className="kh-jc">
      {/* Phones: a plain list replaces the bars. CSS shows one or the other. */}
      <ol className="kh-jc-list" aria-label="Judging criteria, by weight">
        {parsed.map((p, i) => (
          <li key={i} className="kh-jc-list-item">
            <p className="kh-jc-list-title">
              {p.weight !== null ? <span className="kh-jc-list-pct">{p.weight}%</span> : null}
              {p.weight !== null ? <span aria-hidden="true"> · </span> : null}
              <span>{p.name}</span>
            </p>
            {p.body ? <p className="kh-jc-list-body">{p.body}</p> : null}
          </li>
        ))}
      </ol>
      <div className="kh-jc-chart" role="tablist" aria-label="Judging criteria, by weight">
        {parsed.map((p, i) => {
          const on = i === selected;
          const height = p.weight === null ? 60 : 28 + (72 * p.weight) / max;
          return (
            <button
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`kh-jc-tab-${i}`}
              aria-selected={on}
              aria-controls="kh-jc-panel"
              tabIndex={on ? 0 : -1}
              className="kh-jc-bar"
              data-on={on ? "true" : undefined}
              style={{ ["--jc-h" as string]: `${height}%`, ["--jc-c" as string]: shade(i, parsed.length) }}
              onClick={() => setSelected(i)}
              onKeyDown={(e) => onKey(e, i)}
            >
              <span className="kh-jc-fill">
                <span className="kh-jc-icon">
                  <Icon name={p.name} />
                </span>
                {p.weight !== null ? <span className="kh-jc-pct">{p.weight}%</span> : null}
              </span>
              <span className="kh-jc-label">{p.name}</span>
            </button>
          );
        })}
      </div>

      <div
        id="kh-jc-panel"
        role="tabpanel"
        aria-labelledby={`kh-jc-tab-${selected}`}
        className="kh-jc-detail"
        style={{ ["--jc-c" as string]: shade(selected, parsed.length) }}
      >
        <span className="kh-jc-detail-icon">
          <Icon name={current.name} />
        </span>
        <div>
          <p className="kh-jc-detail-weight">
            {current.weight !== null ? `${current.weight}% of the score` : "Criterion"}
            <span className="kh-jc-detail-count">
              {selected + 1} / {parsed.length}
            </span>
          </p>
          <h3 className="kh-jc-detail-title">{current.name}</h3>
          <p className="kh-jc-detail-body">{current.body}</p>
        </div>
        <div className="kh-jc-nav">
          <button type="button" aria-label="Previous criterion" onClick={() => go(selected - 1)}>
            ←
          </button>
          <button type="button" aria-label="Next criterion" onClick={() => go(selected + 1)}>
            →
          </button>
        </div>
      </div>
    </div>
  );
}
