"use client";

import { useActionState, useState } from "react";
import { resetAllRegistrations } from "@/lib/actions/reset-registrations";
import type { FormState } from "@/lib/actions/auth";
import { SubmitButton } from "@/components/submit-button";

const WORD = "RESET";

/** Owner-only: clears every team registration after the word is typed. */
export function ResetRegistrations({ internal, external }: { internal: number; external: number }) {
  const [state, action] = useActionState<FormState, FormData>(resetAllRegistrations, {});
  const [typed, setTyped] = useState("");
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm text-muted">
        Registered teams now: <strong>{internal}</strong> internal, <strong>{external}</strong> external.
      </p>
      <p className="text-sm">
        This permanently deletes every team on both tracks, with their files, payments, consent, Round 1
        projects, scores and saved drafts. Team numbers start again from 1. Applicant accounts and the forms
        are kept. Download the registrations first.
      </p>
      <label className="block text-sm font-semibold" htmlFor="reset-confirm">
        Type {WORD} to confirm
      </label>
      <input
        id="reset-confirm"
        name="confirm"
        className="hs-input max-w-xs"
        autoComplete="off"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      <div className="max-w-xs">
        {typed.trim() === WORD ? (
          <SubmitButton pendingLabel="Deleting…" className="hs-btn hs-btn-danger w-full">Delete all registrations</SubmitButton>
        ) : (
          <button type="button" className="hs-btn hs-btn-danger w-full" disabled>
            Delete all registrations
          </button>
        )}
      </div>
      {state.error ? <p className="text-sm text-danger-strong" role="alert">{state.error}</p> : null}
      {state.ok ? <p className="text-sm text-ok-strong" role="status">{state.ok}</p> : null}
    </form>
  );
}
