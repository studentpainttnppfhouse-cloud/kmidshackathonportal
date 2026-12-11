"use client";

import { useState } from "react";
import { KmidsGate } from "@/components/kmids-gate";

type Track = "internal" | "external";

/**
 * Before an application starts: pick a track. External starts straight away.
 * Internal (KMIDS students only) opens the two questions and the warning
 * first; the server checks the answers again in startApplication.
 */
export function TrackChooser({
  start,
  internalOpen,
  externalOpen,
  initial,
  preconfirmed,
}: {
  start: (data: FormData) => Promise<void>;
  internalOpen: boolean;
  externalOpen: boolean;
  initial: Track | null;
  preconfirmed: boolean;
}) {
  const [chosen, setChosen] = useState<Track | null>(initial);
  return (
    <div className="ad-tracks">
      <div className="ad-track-cards" role="radiogroup" aria-label="Choose your track">
        <button
          type="button"
          role="radio"
          aria-checked={chosen === "internal"}
          className="ad-track-card"
          onClick={() => setChosen("internal")}
        >
          <span className="ad-track-name">
            Internal <span className="ad-track-only">(KMIDS students only)</span>
          </span>
          <span className="ad-track-facts">Free · No ID uploads · Every member must be a KMIDS student</span>
          <span className="ad-track-pick">{chosen === "internal" ? "Selected" : "Choose internal"}</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={chosen === "external"}
          className="ad-track-card"
          onClick={() => setChosen("external")}
        >
          <span className="ad-track-name">External</span>
          <span className="ad-track-facts">Other schools in Thailand · 599 THB per team · One ID per member</span>
          <span className="ad-track-pick">{chosen === "external" ? "Selected" : "Choose external"}</span>
        </button>
      </div>

      {chosen === "internal" ? (
        <div className="ad-track-gate">
          <KmidsGate mode="portal" startAction={start} internalOpen={internalOpen} preconfirmed={preconfirmed} />
        </div>
      ) : chosen === "external" ? (
        <form action={start} className="ad-track-start">
          <input type="hidden" name="track" value="external" />
          <div>
            <h3>External track</h3>
            <p>For students from other schools in Thailand. 599 THB per team.</p>
          </div>
          <button className="ad-button" disabled={!externalOpen}>
            {externalOpen ? "Start external application" : "Not open"}
          </button>
        </form>
      ) : (
        <p className="ad-track-help">Choose a track to start. You cannot change it after your team registers.</p>
      )}
    </div>
  );
}
