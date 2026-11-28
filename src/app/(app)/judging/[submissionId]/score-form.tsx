"use client";

import { useActionState, useState } from "react";
import { Feedback, SubmitButton } from "@/components/form-bits";
import { saveScore, type JudgingState } from "@/lib/actions/competition-judging";
import type { Rubric } from "@/lib/competition/judging";

const initial: JudgingState = {};

export function ScoreForm({
  submissionId,
  rubric,
  disabled,
  initialScores,
  initialComment,
}: {
  submissionId: string;
  rubric: Rubric;
  disabled: boolean;
  initialScores: Record<string, number>;
  initialComment: string;
}) {
  const [state, action] = useActionState(saveScore.bind(null, submissionId), initial);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rubric.map((c) => [c.id, initialScores[c.id] !== undefined ? String(initialScores[c.id]) : ""])),
  );
  const total = rubric.reduce((sum, c) => {
    const n = Number(values[c.id]);
    return sum + (values[c.id] !== "" && Number.isFinite(n) ? n : 0);
  }, 0);
  const max = rubric.reduce((s, c) => s + c.max, 0);

  return (
    <form action={action} className="space-y-5">
      {rubric.map((c) => (
        <div key={c.id}>
          <label className="hs-label" htmlFor={`score-${c.id}`}>
            {c.label} (0 to {c.max})
          </label>
          {c.description ? (
            <p id={`help-${c.id}`} className="mb-1 text-sm text-muted">
              {c.description}
            </p>
          ) : null}
          <input
            id={`score-${c.id}`}
            name={`score:${c.id}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={c.max}
            step={1}
            required
            disabled={disabled}
            aria-describedby={c.description ? `help-${c.id}` : undefined}
            value={values[c.id]}
            onChange={(e) => setValues((v) => ({ ...v, [c.id]: e.target.value }))}
            className="hs-input w-28"
          />
        </div>
      ))}
      <div>
        <label className="hs-label" htmlFor="comment">
          Comment (optional)
        </label>
        <textarea
          id="comment"
          name="comment"
          rows={4}
          maxLength={4000}
          disabled={disabled}
          defaultValue={initialComment}
          className="hs-input"
        />
      </div>
      <p className="text-lg font-bold text-ink" aria-live="polite">
        Total: {total} / {max}
      </p>
      <Feedback state={state} />
      {disabled ? null : <SubmitButton pendingLabel="Saving">Save score</SubmitButton>}
    </form>
  );
}
