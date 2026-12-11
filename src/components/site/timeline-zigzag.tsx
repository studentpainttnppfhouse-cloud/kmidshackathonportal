"use client";

import { useState } from "react";

export type ZigzagItem = { date: string; title: string; body: string; state: "past" | "next" | "later" };

const STATE_LABEL: Record<ZigzagItem["state"], string> = {
  past: "Done",
  next: "Up next",
  later: "Coming up",
};

/**
 * The timeline: stops alternate above and below one axis on wide screens, and
 * left and right of a spine on narrow ones. Hovering a stop lifts it; clicking
 * (or Enter / Space) opens its details. The next stop starts open, so the page
 * still says what matters without a click, and the markup works without JS.
 */
export function TimelineZigzag({ items }: { items: ZigzagItem[] }) {
  const nextIndex = items.findIndex((item) => item.state === "next");
  const [open, setOpen] = useState<number | null>(nextIndex >= 0 ? nextIndex : null);

  return (
    <ol className="kh-zz" style={{ ["--zz-count" as string]: items.length }}>
      {items.map((item, i) => {
        const isOpen = open === i;
        const panelId = `kh-zz-panel-${i}`;
        return (
          <li
            key={i}
            className="kh-zz-item"
            style={{ ["--zz-col" as string]: i + 1 }}
            data-side={i % 2 === 0 ? "up" : "down"}
            data-state={item.state}
            data-open={isOpen ? "true" : undefined}
            aria-current={item.state === "next" ? "step" : undefined}
          >
            <span className="kh-zz-dot" aria-hidden="true" />
            <span className="kh-zz-stem" aria-hidden="true" />
            <button
              type="button"
              className="kh-zz-card"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpen(isOpen ? null : i)}
            >
              <span className="kh-zz-meta">
                <span className="kh-zz-step">{String(i + 1).padStart(2, "0")}</span>
                <span className="kh-zz-badge">{STATE_LABEL[item.state]}</span>
              </span>
              <span className="kh-zz-date">{item.date}</span>
              <span className="kh-zz-title">{item.title}</span>
              <span id={panelId} className="kh-zz-panel" hidden={!isOpen}>
                {item.body || "More details will be announced here."}
              </span>
              <span className="kh-zz-more" aria-hidden="true">
                {isOpen ? "Hide details" : "Details"}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
