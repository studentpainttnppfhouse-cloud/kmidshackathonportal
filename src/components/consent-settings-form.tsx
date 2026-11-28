"use client";

import { useActionState, useState } from "react";
import { Feedback, SubmitButton } from "@/components/form-bits";
import { saveConsentSettings, type ConsentState } from "@/lib/actions/competition-consent";
import { DRAFT_ROUND1, DRAFT_ROUND2 } from "@/lib/competition/consent";

const initial: ConsentState = {};

export function ConsentSettingsForm({
  formId,
  round1Text,
  round2Text,
  round1Due,
  round2Due,
  approved,
}: {
  formId: string;
  round1Text: string;
  round2Text: string;
  round1Due: string;
  round2Due: string;
  approved: boolean;
}) {
  const [state, action] = useActionState(saveConsentSettings, initial);
  const [t1, setT1] = useState(round1Text);
  const [t2, setT2] = useState(round2Text);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="formId" value={formId} />
      <p className="text-sm text-muted">
        Teams get a consent form after staff confirm their registration (Part 1), and again if they are picked for
        the final (Part 2). It stays closed until you tick the approval box.
      </p>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="c-r1" className="hs-label">
            Part 1 wording, Round 1 (Markdown)
          </label>
          <button type="button" className="hs-btn hs-btn-secondary px-3 py-1 text-xs" onClick={() => setT1(DRAFT_ROUND1)}>
            Insert draft wording
          </button>
        </div>
        <textarea id="c-r1" name="consentRound1Text" rows={10} value={t1} onChange={(e) => setT1(e.target.value)} className="hs-input" maxLength={20000} />
        <label htmlFor="c-r1d" className="hs-label mt-2">
          Part 1 due date (optional)
        </label>
        <input id="c-r1d" name="consentRound1Due" type="date" defaultValue={round1Due} className="hs-input max-w-xs" />
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="c-r2" className="hs-label">
            Part 2 wording, Round 2 on-site final (Markdown)
          </label>
          <button type="button" className="hs-btn hs-btn-secondary px-3 py-1 text-xs" onClick={() => setT2(DRAFT_ROUND2)}>
            Insert draft wording
          </button>
        </div>
        <textarea id="c-r2" name="consentRound2Text" rows={10} value={t2} onChange={(e) => setT2(e.target.value)} className="hs-input" maxLength={20000} />
        <label htmlFor="c-r2d" className="hs-label mt-2">
          Part 2 due date (optional)
        </label>
        <input id="c-r2d" name="consentRound2Due" type="date" defaultValue={round2Due} className="hs-input max-w-xs" />
      </div>

      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name="consentApproved" defaultChecked={approved} className="mt-1 accent-pink-500" />
        The consent wording is approved. Teams can open it.
      </label>
      <p className="text-xs text-faint">
        Sending a consent email makes a new team link. Older links stop working. Drafts start with the line
        &quot;DRAFT: to be approved by the organizers.&quot; Remove it once approved.
      </p>

      <Feedback state={state} />
      <SubmitButton className="hs-btn hs-btn-primary" pendingLabel="Saving…">
        Save consent settings
      </SubmitButton>
    </form>
  );
}
