"use client";

import { useId, useState } from "react";
import "./prompt-envelope.css";

/** A sealed envelope. Opening it flips the flap, lifts the letter and reveals the prompt. */
export function PromptEnvelope({ prompt, title = "Phase 1 prompt" }: { prompt: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className={"pe" + (open ? " is-open" : "")}>
      <button type="button" className="pe-env" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)}>
        <span className="pe-back" aria-hidden="true" />
        <span className="pe-letter" aria-hidden="true">
          <i /><i /><i /><i />
        </span>
        <svg className="pe-front" viewBox="0 0 320 200" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 0 L160 110 L320 0 V200 H0 Z" />
          <path className="pe-line" d="M0 200 L130 100 M320 200 L190 100" />
        </svg>
        <span className="pe-flap" aria-hidden="true" />
        <span className="pe-seal" aria-hidden="true">KH</span>
        <span className="pe-label">{open ? "Prompt is open" : "Tap to open the envelope"}</span>
      </button>
      <div id={panelId} className="pe-paper-wrap" role="region" aria-label={title}>
        <div className="pe-paper-clip">
          <article className="pe-paper">
            <h3>{title}</h3>
            {prompt.split(/\n\s*\n/).map((para, i) => (
              <p key={i}>{para}</p>
            ))}
            <button type="button" className="pe-close" onClick={() => setOpen(false)}>Close and re-seal</button>
          </article>
        </div>
      </div>
    </div>
  );
}
