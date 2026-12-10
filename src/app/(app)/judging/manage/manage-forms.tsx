"use client";

import { useActionState, useState } from "react";
import { Feedback, SubmitButton } from "@/components/form-bits";
import {
  addJudge,
  removeJudge,
  saveRubric,
  setJudgingOpen,
  type JudgingState,
} from "@/lib/actions/competition-judging";
import type { Criterion, Rubric } from "@/lib/competition/judging";

const initial: JudgingState = {};

export function OpenSwitch({ open }: { open: boolean }) {
  const [state, action] = useActionState(setJudgingOpen, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-ink">
        Judging is <strong>{open ? "open" : "closed"}</strong>. Judges can only score while it is open.
      </p>
      <input type="hidden" name="open" value={open ? "0" : "1"} />
      <SubmitButton className="hs-btn hs-btn-secondary" pendingLabel="Saving">
        {open ? "Close judging" : "Open judging"}
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

function RemoveJudge({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(removeJudge, initial);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="userId" value={id} />
      <SubmitButton className="hs-btn hs-btn-secondary" pendingLabel="Removing">
        Remove<span className="sr-only"> {name}</span>
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

export function JudgesPanel({
  judges,
  candidates,
}: {
  judges: { id: string; name: string; email: string }[];
  candidates: { id: string; label: string }[];
}) {
  const [state, action] = useActionState(addJudge, initial);
  return (
    <div className="space-y-4">
      {judges.length === 0 ? (
        <p className="text-sm text-muted">No judges yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {judges.map((j) => (
            <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-sm text-ink">
                {j.name} <span className="text-muted">({j.email})</span>
              </span>
              <RemoveJudge id={j.id} name={j.name} />
            </li>
          ))}
        </ul>
      )}
      <form action={action} className="flex flex-wrap items-end gap-3">
        <div className="min-w-[16rem] flex-1">
          <label className="hs-label" htmlFor="judge-user">
            Add a judge
          </label>
          <select id="judge-user" name="userId" required defaultValue="" className="hs-input">
            <option value="" disabled>
              Choose a person
            </option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <SubmitButton className="hs-btn hs-btn-primary" pendingLabel="Adding">
          Add judge
        </SubmitButton>
      </form>
      <Feedback state={state} />
    </div>
  );
}

function newId(): string {
  return `c${Math.random().toString(36).slice(2, 8)}`;
}

export function RubricEditor({ rubric, hasScores }: { rubric: Rubric; hasScores: boolean }) {
  const [state, action] = useActionState(saveRubric, initial);
  const [rows, setRows] = useState<Criterion[]>(rubric);
  const update = (i: number, patch: Partial<Criterion>) =>
    setRows((list) => list.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="rubric" value={JSON.stringify(rows)} />
      {rows.map((c, i) => (
        <fieldset key={c.id} className="space-y-2 rounded-xl border border-line p-3">
          <legend className="px-1 text-xs font-semibold text-faint">Criterion {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
            <div>
              <label className="hs-label" htmlFor={`label-${c.id}`}>
                Name
              </label>
              <input
                id={`label-${c.id}`}
                className="hs-input"
                value={c.label}
                maxLength={120}
                onChange={(e) => update(i, { label: e.target.value })}
              />
            </div>
            <div>
              <label className="hs-label" htmlFor={`max-${c.id}`}>
                Max score
              </label>
              <input
                id={`max-${c.id}`}
                className="hs-input"
                type="number"
                min={1}
                max={100}
                step={1}
                value={c.max}
                onChange={(e) => update(i, { max: Number(e.target.value) })}
              />
            </div>
          </div>
          <div>
            <label className="hs-label" htmlFor={`desc-${c.id}`}>
              Help text for judges
            </label>
            <input
              id={`desc-${c.id}`}
              className="hs-input"
              value={c.description}
              maxLength={600}
              onChange={(e) => update(i, { description: e.target.value })}
            />
          </div>
          <label className="hs-label">Weight (%)
            <input type="number" className="hs-input" min={1} max={100} value={c.weight ?? ""}
              onChange={(e) => update(i, { weight: e.target.value ? Number(e.target.value) : undefined })} />
          </label>
          <button
            type="button"
            className="hs-btn hs-btn-secondary"
            disabled={rows.length <= 1}
            onClick={() => setRows((list) => list.filter((_, j) => j !== i))}
          >
            Remove criterion
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="hs-btn hs-btn-secondary"
        disabled={rows.length >= 10}
        onClick={() => setRows((list) => [...list, { id: newId(), label: "", description: "", max: 10 }])}
      >
        Add criterion
      </button>
      {hasScores ? (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" name="confirm" className="mt-1" />
          <span>
            Scores already exist. Changing the rubric makes earlier scores inconsistent. I understand and want to save
            anyway.
          </span>
        </label>
      ) : null}
      <Feedback state={state} />
      <SubmitButton className="hs-btn hs-btn-primary" pendingLabel="Saving">
        Save rubric
      </SubmitButton>
    </form>
  );
}
