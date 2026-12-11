"use client";

import { useEffect, useState } from "react";
import {
  CONFIRM_FIELDS,
  EXTERNAL_PATH,
  GATE_QUESTIONS,
  INTERNAL_CONFIRMED_PATH,
  KMIDS_WARNING,
  externalReason,
  gateStep,
  type GateAnswer,
} from "@/lib/competition/kmids-gate";
import "./kmids-gate.css";

/** The big warning, with a light sweep across it. */
export function KmidsWarning() {
  return (
    <div className="kg-warning" role="note" aria-label="Important">
      <span className="kg-warning-icon" aria-hidden="true">
        !
      </span>
      <div>
        <p className="kg-warning-title">KMIDS students only</p>
        <p className="kg-warning-text">{KMIDS_WARNING}</p>
      </div>
    </div>
  );
}

function YesNo({ onAnswer }: { onAnswer: (a: "yes" | "no") => void }) {
  return (
    <div className="kg-choices">
      <button type="button" className="kg-btn kg-btn-yes" onClick={() => onAnswer("yes")}>
        Yes
      </button>
      <button type="button" className="kg-btn kg-btn-no" onClick={() => onAnswer("no")}>
        No
      </button>
    </div>
  );
}

/**
 * Two questions, one at a time, before the internal track.
 *
 * - "page": the public gate. Yes + Yes links to the applicant portal; a No
 *   sends people to external registration.
 * - "portal": inside My application. Yes + Yes shows the Start button, which
 *   posts both answers so the server can check them again.
 */
export function KmidsGate({
  mode,
  startAction,
  internalOpen = true,
  preconfirmed = false,
  externalHref,
}: {
  mode: "page" | "portal";
  startAction?: (data: FormData) => Promise<void>;
  internalOpen?: boolean;
  preconfirmed?: boolean;
  externalHref?: string;
}) {
  const [student, setStudent] = useState<GateAnswer>(preconfirmed ? "yes" : null);
  const [team, setTeam] = useState<GateAnswer>(preconfirmed ? "yes" : null);
  const step = gateStep(student, team);
  const reason = externalReason(student, team);
  const goExternal = externalHref ?? (mode === "page" ? EXTERNAL_PATH : "/applications?track=external&kmids=no");

  // On the public page a No moves on to external registration by itself.
  const [seconds, setSeconds] = useState(6);
  useEffect(() => {
    if (step !== "external" || mode !== "page") return;
    if (seconds <= 0) {
      window.location.assign(goExternal);
      return;
    }
    const t = window.setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [step, mode, seconds, goExternal]);

  const reset = () => {
    setStudent(null);
    setTeam(null);
    setSeconds(6);
  };

  return (
    <div className="kg">
      <KmidsWarning />

      <div className="kg-card" aria-live="polite">
        {step === "student" || step === "team" ? (
          <>
            <p className="kg-step">Question {step === "student" ? 1 : 2} of 2</p>
            <h2 className="kg-question">{step === "student" ? GATE_QUESTIONS.student : GATE_QUESTIONS.team}</h2>
            {step === "team" ? <p className="kg-hint">Every member, including you, must be a KMIDS student.</p> : null}
            <YesNo onAnswer={(a) => (step === "student" ? setStudent(a) : setTeam(a))} />
          </>
        ) : step === "internal" ? (
          <>
            <p className="kg-step kg-step-ok">Both answers: yes</p>
            <h2 className="kg-question">You can register on the internal track.</h2>
            <p className="kg-hint">The internal track is free and needs no ID uploads.</p>
            {mode === "page" ? (
              <a className="kg-btn kg-btn-go" href={INTERNAL_CONFIRMED_PATH}>
                Continue to internal registration
              </a>
            ) : (
              <form action={startAction} className="kg-start">
                <input type="hidden" name="track" value="internal" />
                <input type="hidden" name={CONFIRM_FIELDS.student} value="yes" />
                <input type="hidden" name={CONFIRM_FIELDS.team} value="yes" />
                <button className="kg-btn kg-btn-go" disabled={!internalOpen}>
                  {internalOpen ? "Start internal application" : "Not open"}
                </button>
              </form>
            )}
          </>
        ) : (
          <>
            <p className="kg-step kg-step-stop">Please use the external track</p>
            <h2 className="kg-question">{reason}</h2>
            <a className="kg-btn kg-btn-go" href={goExternal}>
              Continue to external registration
            </a>
            {mode === "page" ? <p className="kg-hint">Taking you there in {Math.max(seconds, 0)} seconds.</p> : null}
          </>
        )}
        {step !== "student" ? (
          <button type="button" className="kg-restart" onClick={reset}>
            Start the questions again
          </button>
        ) : null}
      </div>
    </div>
  );
}
