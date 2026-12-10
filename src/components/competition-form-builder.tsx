"use client";

import { useActionState, useMemo, useState } from "react";
import { Feedback, SubmitButton } from "@/components/form-bits";
import { Field } from "@/components/competition-form";
import { saveCompetitionDefinition, type AdminState } from "@/lib/actions/competition-admin";
import {
  BUILDER_TYPES,
  TYPE_LABEL,
  expandSection,
  hasOptions,
  isProtectedQuestion,
  newQuestionId,
  type BuilderType,
  type CQuestion,
  type CSection,
  type CStage,
  type CompetitionDefinition,
} from "@/lib/competition/schema";

/**
 * The competition form builder. It works like Google Forms: every question is
 * a card, the card you are on opens up for editing, and the preview on the
 * right is drawn by the same component the public form uses. Nobody types an
 * id or a key: new questions get one behind the scenes.
 *
 * Questions the form relies on (team name, member count, member names and
 * emails, eligibility stops, the Round 1 folder) can be reworded but not
 * removed or retyped. The server enforces the same rule.
 */

type ListKey = "questions" | "memberQuestions" | "after";
type Tab = "register" | "f" | "h";
type Loc = { tab: Tab; section: number; list: ListKey; index: number };

const initial: AdminState = {};

const LIST_LABEL: Record<ListKey, string> = {
  questions: "",
  memberQuestions: "Asked once for each team member",
  after: "Asked once, after the members",
};

function sectionsOf(d: CompetitionDefinition, tab: Tab): CSection[] {
  return tab === "register" ? d.sections : d[tab].sections;
}

function withSections(d: CompetitionDefinition, tab: Tab, sections: CSection[]): CompetitionDefinition {
  if (tab === "register") return { ...d, sections };
  return { ...d, [tab]: { ...d[tab], sections } };
}

function blankQuestion(d: CompetitionDefinition, section: CSection, list: ListKey): CQuestion {
  return {
    id: newQuestionId(d.track, section.key, list === "memberQuestions"),
    type: "short_text",
    label: list === "memberQuestions" ? "New question about member {n}" : "Untitled question",
    required: false,
  };
}

export function CompetitionFormBuilder({ formId, definition }: { formId: string; definition: CompetitionDefinition }) {
  const [state, action] = useActionState(saveCompetitionDefinition, initial);
  const [draft, setDraft] = useState(definition);
  const [tab, setTab] = useState<Tab>("register");
  const [active, setActive] = useState<string | null>(null);
  const json = useMemo(() => JSON.stringify(draft), [draft]);

  const sections = sectionsOf(draft, tab);
  const stage: CStage | null = tab === "register" ? null : draft[tab];

  const editSection = (index: number, change: (s: CSection) => CSection) =>
    setDraft((d) => {
      const list = sectionsOf(d, tab).map((s, i) => (i === index ? change(s) : s));
      return withSections(d, tab, list);
    });

  const editList = (loc: Omit<Loc, "index" | "tab">, change: (qs: CQuestion[]) => CQuestion[]) =>
    editSection(loc.section, (s) => ({ ...s, [loc.list]: change([...(s[loc.list] ?? [])]) }));

  const updateQuestion = (loc: Loc, patch: Partial<CQuestion>) =>
    editList(loc, (qs) => qs.map((q, i) => (i === loc.index ? { ...q, ...patch } : q)));

  const move = (loc: Loc, by: -1 | 1) =>
    editList(loc, (qs) => {
      const to = loc.index + by;
      if (to < 0 || to >= qs.length) return qs;
      [qs[loc.index], qs[to]] = [qs[to], qs[loc.index]];
      return qs;
    });

  const remove = (loc: Loc) => editList(loc, (qs) => qs.filter((_, i) => i !== loc.index));

  const add = (sectionIndex: number, list: ListKey, after?: number) => {
    const section = sections[sectionIndex];
    const q = blankQuestion(draft, section, list);
    editList({ section: sectionIndex, list }, (qs) => {
      const at = after === undefined ? qs.length : after + 1;
      qs.splice(at, 0, q);
      return qs;
    });
    setActive(q.id);
  };

  const duplicate = (loc: Loc, q: CQuestion) => {
    const section = sections[loc.section];
    const copy: CQuestion = { ...q, id: newQuestionId(draft.track, section.key, loc.list === "memberQuestions") };
    delete copy.locked;
    editList(loc, (qs) => {
      qs.splice(loc.index + 1, 0, copy);
      return qs;
    });
    setActive(copy.id);
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: "register", label: "Registration" },
    { key: "f", label: "Round 1 submission" },
    { key: "h", label: "Finalist confirmation" },
  ];

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <form action={action} className="space-y-5">
        <input type="hidden" name="formId" value={formId} />
        <input type="hidden" name="definition" value={json} />

        <div className="hs-seg flex flex-wrap gap-1" role="tablist" aria-label="Which part of the form">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => {
                setTab(t.key);
                setActive(null);
              }}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                tab === t.key ? "bg-brand text-white shadow-sm" : "text-muted hover:bg-tint/60"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* The form's own header card, like the title card in Google Forms. */}
        <div className="rounded-2xl border border-line border-t-[6px] border-t-brand bg-surface p-5 shadow-sm">
          {tab === "register" ? (
            <>
              <input
                aria-label="Form title"
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                className="w-full border-b border-transparent bg-transparent pb-1 text-2xl font-bold text-ink outline-none focus:border-brand"
              />
              <AutoText
                label="Form description"
                value={draft.intro}
                onChange={(v) => setDraft((d) => ({ ...d, intro: v }))}
                placeholder="Form description"
                rows={4}
              />
            </>
          ) : stage ? (
            <>
              <input
                aria-label="Part title"
                value={stage.title}
                onChange={(e) => setDraft((d) => ({ ...d, [tab]: { ...d[tab as "f" | "h"], title: e.target.value } }))}
                className="w-full border-b border-transparent bg-transparent pb-1 text-2xl font-bold text-ink outline-none focus:border-brand"
              />
              <AutoText
                label="Instructions"
                value={stage.intro}
                onChange={(v) => setDraft((d) => ({ ...d, [tab]: { ...d[tab as "f" | "h"], intro: v } }))}
                placeholder="Instructions for the team"
                rows={6}
              />
              {tab === "h" ? (
                <p className="mt-2 text-xs text-faint">Stays private until the owner opens finalist confirmation.</p>
              ) : null}
            </>
          ) : null}
        </div>

        {sections.map((section, si) => (
          <div key={section.key} className="space-y-3">
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
                Section {si + 1} of {sections.length}
              </p>
              <input
                aria-label="Section title"
                value={section.title}
                onChange={(e) => editSection(si, (s) => ({ ...s, title: e.target.value }))}
                className="mt-1 w-full border-b border-transparent bg-transparent pb-1 text-lg font-bold text-ink outline-none focus:border-brand"
              />
              <AutoText
                label="Section description"
                value={section.intro ?? ""}
                onChange={(v) => editSection(si, (s) => ({ ...s, intro: v }))}
                placeholder="Description (optional)"
                rows={2}
              />
            </div>

            {(["questions", "memberQuestions", "after"] as ListKey[]).map((list) => {
              const qs = section[list];
              if (!qs) return null;
              return (
                <div key={list} className={list === "questions" ? "space-y-3" : "space-y-3 border-l-4 border-tint pl-3"}>
                  {LIST_LABEL[list] ? (
                    <p className="text-xs font-semibold text-brand-deep">
                      {LIST_LABEL[list]}
                      {list === "memberQuestions" ? (
                        <span className="font-normal text-faint"> (write {"{n}"} where the member number should go)</span>
                      ) : null}
                    </p>
                  ) : null}
                  {qs.map((q, qi) => {
                    const loc: Loc = { tab, section: si, list, index: qi };
                    return (
                      <QuestionCard
                        key={q.id}
                        q={q}
                        isProtected={existsIn(definition, q.id) && isProtectedQuestion(q, definition)}
                        active={active === q.id}
                        first={qi === 0}
                        last={qi === qs.length - 1}
                        onOpen={() => setActive(q.id)}
                        onChange={(patch) => updateQuestion(loc, patch)}
                        onMove={(by) => move(loc, by)}
                        onDuplicate={() => duplicate(loc, q)}
                        onDelete={() => remove(loc)}
                        onAddBelow={() => add(si, list, qi)}
                      />
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => add(si, list)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line py-3 text-sm font-semibold text-brand-deep transition hover:border-brand hover:bg-tint/40"
                  >
                    <span aria-hidden="true" className="text-lg leading-none">+</span> Add question
                    {list === "memberQuestions" ? " for each member" : list === "after" ? " after the members" : ""}
                  </button>
                </div>
              );
            })}
          </div>
        ))}

        <div className="grid gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:grid-cols-2">
          <div>
            <label className="hs-label">Submit button text</label>
            <input
              value={stage ? stage.submitLabel : draft.registerLabel}
              onChange={(e) =>
                setDraft((d) =>
                  tab === "register"
                    ? { ...d, registerLabel: e.target.value }
                    : { ...d, [tab]: { ...d[tab], submitLabel: e.target.value } },
                )
              }
              className="hs-input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="hs-label">
              Confirmation message{" "}
              <span className="font-normal text-faint">
                ({tab === "register" ? "{teamId}" : "{teamId}, {BangkokTimestamp}, {submissionReference}"} are filled in for you)
              </span>
            </label>
            <textarea
              value={stage ? stage.receipt : draft.receipt}
              rows={3}
              onChange={(e) =>
                setDraft((d) =>
                  tab === "register"
                    ? { ...d, receipt: e.target.value }
                    : { ...d, [tab]: { ...d[tab], receipt: e.target.value } },
                )
              }
              className="hs-input"
            />
          </div>
        </div>

        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow">
          <Feedback state={state} />
          <SubmitButton className="hs-btn hs-btn-primary" pendingLabel="Saving…">
            Save form
          </SubmitButton>
          <button type="button" className="hs-btn hs-btn-ghost" onClick={() => setDraft(definition)}>
            Discard changes
          </button>
        </div>
      </form>

      <aside className="xl:sticky xl:top-4" aria-label="Live preview">
        <div className="rounded-2xl border border-line bg-surface-2 p-4">
          <p className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-faint">
            <span>Live preview</span>
            <span className="normal-case tracking-normal">as teams will see it</span>
          </p>
          <Preview sections={sections} />
        </div>
      </aside>
    </div>
  );
}

function existsIn(d: CompetitionDefinition, id: string): boolean {
  return [...d.sections, ...d.f.sections, ...d.h.sections].some((s) =>
    [...s.questions, ...(s.memberQuestions ?? []), ...(s.after ?? [])].some((q) => q.id === id),
  );
}

/** The same field component the public form draws, with one member shown. */
function Preview({ sections }: { sections: CSection[] }) {
  return (
    <div className="max-h-[75vh] space-y-4 overflow-y-auto pr-1" inert>
      {sections.map((section) => {
        const qs = expandSection(section, 1);
        return (
          <div key={section.key} className="space-y-4 rounded-xl bg-surface p-4">
            <p className="text-base font-bold text-ink">{section.title}</p>
            {section.intro ? <p className="whitespace-pre-line text-xs text-muted">{section.intro}</p> : null}
            {qs.length === 0 ? <p className="text-xs text-faint">No questions in this section yet.</p> : null}
            {qs.map((q) => (
              <div key={q.id} className={q.showIf ? "opacity-70" : undefined}>
                <Field q={{ ...q, id: `preview-${q.id}` }} maxBytes={8 * 1024 * 1024} team={null} />
                {q.showIf ? <p className="mt-1 text-[11px] text-faint">Only shown after a matching earlier answer.</p> : null}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function AutoText({
  label,
  value,
  onChange,
  placeholder,
  rows,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  rows: number;
}) {
  return (
    <textarea
      aria-label={label}
      value={value}
      rows={rows}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="mt-2 w-full resize-y rounded-lg border border-transparent bg-transparent p-1 text-sm text-muted outline-none hover:border-line focus:border-brand"
    />
  );
}

function QuestionCard({
  q,
  isProtected,
  active,
  first,
  last,
  onOpen,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
  onAddBelow,
}: {
  q: CQuestion;
  isProtected: boolean;
  active: boolean;
  first: boolean;
  last: boolean;
  onOpen: () => void;
  onChange: (patch: Partial<CQuestion>) => void;
  onMove: (by: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAddBelow: () => void;
}) {
  const off = q.type === "document" && q.enabled === false;

  if (!active) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className={`block w-full rounded-2xl border border-line bg-surface p-4 text-left shadow-sm transition hover:border-brand/60 hover:shadow ${off ? "opacity-60" : ""}`}
      >
        <span className="flex items-start justify-between gap-3">
          <span className="text-sm font-semibold text-ink">
            {q.label}
            {q.required ? <span className="ml-1 text-danger-strong">*</span> : null}
          </span>
          <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
            {TYPE_LABEL[q.type]}
          </span>
        </span>
        {q.help ? <span className="mt-1 block text-xs text-faint">{q.help}</span> : null}
        {hasOptions(q.type) ? (
          <span className="mt-2 block text-xs text-muted">{(q.options ?? []).join("  ·  ")}</span>
        ) : null}
        {off ? <span className="mt-1 block text-xs font-semibold text-faint">Switched off: not asked</span> : null}
      </button>
    );
  }

  const typeLocked = isProtected;
  const optionsLocked = isProtected;

  return (
    <div className="rounded-2xl border border-line border-l-[6px] border-l-brand bg-surface p-4 shadow-md">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <textarea
          aria-label="Question"
          value={q.label}
          rows={2}
          autoFocus
          onChange={(e) => onChange({ label: e.target.value })}
          className="hs-input flex-1 bg-surface-2 text-sm font-semibold"
        />
        <select
          aria-label="Question type"
          value={q.type}
          disabled={typeLocked}
          onChange={(e) => {
            const type = e.target.value as BuilderType;
            const patch: Partial<CQuestion> = { type };
            if (hasOptions(type) && !(q.options ?? []).length) patch.options = ["Option 1"];
            if (type === "confirm" && !q.confirmLabel) patch.confirmLabel = "I confirm";
            onChange(patch);
          }}
          className="hs-input sm:w-52"
        >
          {typeLocked && !(BUILDER_TYPES as readonly string[]).includes(q.type) ? (
            <option value={q.type}>{TYPE_LABEL[q.type]}</option>
          ) : null}
          {BUILDER_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </div>

      <input
        aria-label="Description"
        value={q.help ?? ""}
        placeholder="Description (optional)"
        onChange={(e) => onChange({ help: e.target.value })}
        className="mt-2 w-full border-b border-line bg-transparent py-1 text-xs text-muted outline-none focus:border-brand"
      />

      {hasOptions(q.type) ? (
        <OptionsEditor
          type={q.type}
          options={q.options ?? []}
          locked={optionsLocked}
          onChange={(options) => onChange({ options })}
        />
      ) : null}

      {q.type === "confirm" ? (
        <div className="mt-3">
          <label className="hs-label">Tick-box text</label>
          <input
            value={q.confirmLabel ?? ""}
            onChange={(e) => onChange({ confirmLabel: e.target.value })}
            className="hs-input max-w-xs"
          />
        </div>
      ) : null}

      {isProtected ? (
        <p className="mt-3 rounded-lg bg-tint/50 px-3 py-2 text-xs text-brand-deep">
          Core question. You can change its wording, but not remove it or change its type, because the form needs it to
          work.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-line pt-3 text-sm">
        <div className="mr-auto flex items-center gap-1">
          <IconButton label="Move up" disabled={first} onClick={() => onMove(-1)}>
            ↑
          </IconButton>
          <IconButton label="Move down" disabled={last} onClick={() => onMove(1)}>
            ↓
          </IconButton>
          <IconButton label="Add a question below" onClick={onAddBelow}>
            +
          </IconButton>
        </div>
        {q.type === "document" ? (
          <label className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={q.enabled !== false}
              onChange={(e) => onChange({ enabled: e.target.checked })}
              className="accent-pink-500"
            />
            Ask for this file
          </label>
        ) : null}
        {!isProtected ? (
          <>
            <button type="button" onClick={onDuplicate} className="text-xs font-semibold text-muted hover:text-ink">
              Duplicate
            </button>
            <button type="button" onClick={onDelete} className="text-xs font-semibold text-danger-strong hover:underline">
              Delete
            </button>
          </>
        ) : null}
        <label className="flex items-center gap-2 border-l border-line pl-4 text-xs font-semibold text-ink">
          Required
          <input
            type="checkbox"
            role="switch"
            checked={q.required}
            disabled={q.locked}
            onChange={(e) => onChange({ required: e.target.checked })}
            className="h-4 w-4 accent-pink-500"
          />
        </label>
      </div>
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-full text-base text-muted transition hover:bg-tint/60 hover:text-ink disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function OptionsEditor({
  type,
  options,
  locked,
  onChange,
}: {
  type: CQuestion["type"];
  options: string[];
  locked: boolean;
  onChange: (options: string[]) => void;
}) {
  const marker = type === "checkboxes" ? "rounded-sm" : type === "radio" ? "rounded-full" : "";
  return (
    <ol className="mt-3 space-y-1.5">
      {options.map((option, i) => (
        <li key={i} className="flex items-center gap-2">
          {type === "dropdown" ? (
            <span className="w-5 text-right text-xs text-faint">{i + 1}.</span>
          ) : (
            <span aria-hidden="true" className={`h-4 w-4 shrink-0 border-2 border-line ${marker}`} />
          )}
          <input
            aria-label={`Option ${i + 1}`}
            value={option}
            readOnly={locked}
            onChange={(e) => onChange(options.map((o, j) => (j === i ? e.target.value : o)))}
            className="flex-1 border-b border-transparent bg-transparent py-1 text-sm text-ink outline-none hover:border-line focus:border-brand"
          />
          {!locked && options.length > 1 ? (
            <IconButton label={`Remove option ${i + 1}`} onClick={() => onChange(options.filter((_, j) => j !== i))}>
              ×
            </IconButton>
          ) : null}
        </li>
      ))}
      {!locked && options.length < 12 ? (
        <li>
          <button
            type="button"
            onClick={() => onChange([...options, `Option ${options.length + 1}`])}
            className="ml-6 text-sm font-semibold text-brand-deep hover:underline"
          >
            Add option
          </button>
        </li>
      ) : null}
    </ol>
  );
}
