"use client";

import { LINE_GROUP_URL } from "@/lib/competition/community";
import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import {
  CHECKBOX_SEPARATOR,
  expandSection,
  fieldName,
  isVisible,
  memberCountFrom,
  validateQuestions,
  MAX_MEMBERS,
  type Concrete,
  type CSection,
} from "@/lib/competition/schema";
import { formatBytes } from "@/lib/attachments";
import { parseSlipQr } from "@/lib/competition/slip-qr-core";
import { renderMarkdown } from "@/lib/markdown";
import type { RegisterState, StageState } from "@/lib/actions/competition-public";
import { InfoButtons, type InfoDocs } from "@/components/competition-info";
import { CompetitionTime } from "./competition-time";
import "./competition-fields.css";

/**
 * Answering a competition form, one lettered part at a time.
 *
 * Every part stays in the DOM (hidden, not unmounted) so the final post carries
 * all of them, but member blocks past the chosen count *are* unmounted: choose
 * four, fill them in, change to two, and members three to four are gone from the
 * post as well as the screen. The server re-checks the same thing with the same
 * function, so this is a convenience, not the control.
 */

type Values = Record<string, string>;

export type PaymentPanel = {
  payeeName: string;
  bankName: string;
  accountNumber: string;
  promptPayId: string;
  paymentQr: string;
  expectedFee: string;
  /** Markdown shown above the payee details. */
  paymentInstructions: string;
  /** Small data-URL images (QR codes, bank screenshots). */
  paymentImages: string[];
};

export type TeamSummary = { code: string; name: string; roster: string[] };

type Common = {
  formId: string;
  sections: CSection[];
  maxBytes: number;
  submitLabel: string;
  /** Rules, privacy and refund pop-ups. A missing one hides its button. */
  info?: InfoDocs | null;
  initialStep?: string;
  /** Drafts and submitted corrections use the same c_ field keys. */
  draft?: Record<string, string>;
};

/** Result of saving a draft (applicant accounts only). */
export type DraftState = { error?: string; ok?: string; savedFiles?: Record<string, string> };

type RegisterProps = Common & {
  mode: "register";
  action: (state: RegisterState, formData: FormData) => Promise<RegisterState>;
  payment?: PaymentPanel | null;
  /** Applicant accounts: saved answers to put back, and the save action. */
  savedFiles?: Record<string, string>;
  draftAction?: (state: DraftState, formData: FormData) => Promise<DraftState>;
  /** Extra hidden fields posted with both buttons, e.g. the application id. */
  hidden?: Record<string, string>;
};

type StageProps = Common & {
  mode: "F" | "H";
  action: (state: StageState, formData: FormData) => Promise<StageState>;
  token: string;
  team: TeamSummary;
  deadlineText?: string;
  naming?: ReactNode;
};

const md = (source: string) => ({ __html: renderMarkdown(source, { breaks: true }) });

function readValues(form: HTMLFormElement | null): Values {
  const out: Values = {};
  if (!form) return out;
  const data = new FormData(form);
  for (const [key, value] of data.entries()) {
    if (typeof value === "string" && key.startsWith("c_")) out[key] = value;
  }
  return out;
}

function newKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function CompetitionForm(props: RegisterProps | StageProps) {
  const register = props.mode === "register";
  const formRef = useRef<HTMLFormElement | null>(null);
  const [values, setValues] = useState<Values>(() => props.draft ?? {});
  const [step, setStep] = useState(() => Math.max(0, props.sections.findIndex(s => s.key === props.initialStep)));
  const [stepError, setStepError] = useState("");
  const [invalidField, setInvalidField] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [idempotencyKey] = useState(newKey);

  const [registerState, registerAction] = useActionState(
    register ? (props as RegisterProps).action : async (s: RegisterState) => s,
    {} as RegisterState,
  );
  const [stageState, stageAction] = useActionState(
    register ? async (s: StageState) => s : (props as StageProps).action,
    {} as StageState,
  );
  const [draftState, draftFormAction, savingDraft] = useActionState(
    register && (props as RegisterProps).draftAction
      ? (props as RegisterProps).draftAction!
      : async (s: DraftState) => s,
    {} as DraftState,
  );
  const serverError = register ? registerState.error : stageState.error;
  const serverField = register ? registerState.field : stageState.field;

  // --- Saved draft (applicant accounts) ----------------------------------
  // Use native default values as soon as each field mounts, including conditional
  // questions. No timer and no second render are needed to display saved answers.
  const savedFiles = draftState.savedFiles ?? (props.mode === "register" ? props.savedFiles : undefined);

  const read = (name: string) => values[name] ?? "";
  const members = register
    ? memberCountFrom(props.sections, read)
    : (props as StageProps).team.roster.length;

  const sections = props.sections;
  const last = step === sections.length - 1;
  const focusField = (name: string) => {
    setInvalidField(name);
    const index = sections.findIndex(section =>
      expandSection(section, MAX_MEMBERS).some(q => fieldName(q.id) === name));
    if (index >= 0) setStep(index);
    setReviewing(false);
    requestAnimationFrame(() => {
      const form = formRef.current;
      const control = form?.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"], [name="${CSS.escape(name + "__link")}"]`);
      const target = control?.getAttribute("type") === "hidden"
        ? control.parentElement?.querySelector<HTMLElement>("button, input[type='checkbox']")
        : control;
      target?.focus({ preventScroll: true });
      target?.parentElement?.scrollIntoView({ block: "center" });
    });
  };

  // Jump to the part holding the field the server complained about.
  useEffect(() => {
    if (!serverField) return;
    focusField(serverField);
  }, [serverError, serverField, sections]);

  const checkSections = (list: CSection[]) => {
    const form = formRef.current;
    if (!form) return "Please reload the page.";
    const validationOnly = new FormData(form);
    // Validate saved attachments without downloading them. These stand-ins never
    // reach the submission, whose files are independently checked on the server.
    for (const [id, fileName] of Object.entries(savedFiles ?? {})) {
      const key = fieldName(id);
      const selected = validationOnly.get(key);
      if ((!selected || (selected instanceof File && !selected.size)) && fileName && !validationOnly.has(key + "__link")) {
        validationOnly.set(key, new File(["."], "saved.pdf", { type: "application/pdf" }));
      }
    }
    const result = validateQuestions(list, validationOnly, {
      members: register ? (list.some((s) => s.questions.some((q) => q.type === "member_count")) ? null : members) : members,
      maxBytes: props.maxBytes,
      memberNames: register ? undefined : (props as StageProps).team.roster,
    });
    if (!result.ok) {
      const count = list.flatMap(s => s.questions).find(q => q.type === "member_count");
      if (result.field) focusField(result.field);
      else if (!members && count) focusField(fieldName(count.id));
      else setInvalidField("");
      return result.error;
    }
    return "";
  };

  const goTo = (index: number) => {
    setStepError("");
    setInvalidField("");
    setReviewing(false);
    setStep(index);
    requestAnimationFrame(() => {
      const form = formRef.current;
      form?.querySelector<HTMLElement>("fieldset:not([hidden]) > legend")?.focus({ preventScroll: true });
      form?.scrollIntoView({ block: "start" });
    });
  };

  const next = () => {
    const error = checkSections([sections[step]]);
    setStepError(error);
    if (error) return;
    goTo(Math.min(step + 1, sections.length - 1));
  };

  const back = () => {
    goTo(Math.max(0, step - 1));
  };

  // --- Done -----------------------------------------------------------------
  if (register && registerState.done) {
    const done = registerState.done;
    return <RegistrationReceipt done={done} />;
  }
  if (!register && stageState.done) {
    return (
      <div role="status" className="space-y-4">
        <p className="text-4xl" aria-hidden="true">✓</p>
        <div className="hs-prose hs-prose-compact" dangerouslySetInnerHTML={md(stageState.done.receipt)} />
        {props.mode === "F" && <button type="button" className="hs-btn hs-btn-secondary" onClick={() => window.location.reload()}>Review or correct your entry</button>}
      </div>
    );
  }

  const stopMessage = sections[step]
    ? expandSection(sections[step], members)
        .filter((q) => q.stop && isVisible(q, read) && read(fieldName(q.id)) === q.stop.value)
        .map((q) => q.stop!.message)[0]
    : undefined;

  return (
    <form
      ref={formRef}
      action={register ? registerAction : stageAction}
      noValidate
      onChange={() => { setStepError(""); setInvalidField(""); setValues(readValues(formRef.current)); }}
      onReset={event => event.preventDefault()}
      className="cp-form relative space-y-6"
    >
      <input type="hidden" name="formId" value={props.formId} />
      {register ? <input type="hidden" name="idempotencyKey" value={idempotencyKey} /> : null}
      {register && (props as RegisterProps).hidden
        ? Object.entries((props as RegisterProps).hidden!).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))
        : null}
      {!register ? <input type="hidden" name="token" value={(props as StageProps).token} /> : null}
      <div className="hs-honeypot" aria-hidden="true">
        <label htmlFor="company_website">Company website (leave this empty)</label>
        <input id="company_website" name="company_website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>

      {sections.length > 1 ? (
        <ol className="cp-form-steps" aria-label="Parts of this form">
          {sections.map((s, i) => (
            <li key={s.key}>
              <button
                type="button"
                title={s.title}
                aria-label={s.title}
                onClick={() => goTo(i)}
                aria-current={i === step ? "step" : undefined}
              >
                {s.key}
              </button>
            </li>
          ))}
        </ol>
      ) : null}

      {sections.map((section, index) => (
        <fieldset key={section.key} hidden={index !== step || reviewing} className="space-y-6">
          <legend className="cp-section-title text-lg font-bold text-ink" tabIndex={-1}>{section.title}</legend>
          {section.intro ? <div className="hs-prose hs-prose-compact text-sm text-muted" dangerouslySetInnerHTML={md(section.intro)} /> : null}
          {register && section.key === "E" && (props as RegisterProps).payment ? (
            <PaymentDetails payment={(props as RegisterProps).payment!} info={props.info} />
          ) : null}
          {section.key === "D" && props.info && (props.info.rules || props.info.privacy) ? (
            <div className="space-y-2 rounded-2xl border border-line bg-tint/40 p-4 text-sm">
              <p className="text-muted">Read these before you tick the boxes below.</p>
              <InfoButtons info={props.info} show={["rules", "privacy"]} />
            </div>
          ) : null}
          <SectionFields
            section={section}
            members={members}
            read={read}
            maxBytes={props.maxBytes}
            team={register ? null : (props as StageProps).team}
            savedFiles={savedFiles}
            onPick={(name, value) => { setStepError(""); setInvalidField(""); setValues(current => ({ ...current, [name]: value })); }}
            invalidField={invalidField}
            error={stepError || serverError}
          />
        </fieldset>
      ))}

      {reviewing && !register ? (
        <ReviewPanel
          roundOne={props.mode === "F"}
          values={values}
          sections={sections}
          members={members}
          team={(props as StageProps).team}
          deadlineText={(props as StageProps).deadlineText}
        />
      ) : null}

      {stopMessage ? (
        <p role="alert" className="hs-feedback hs-feedback-error">
          <span aria-hidden="true">⚠</span> {stopMessage}
        </p>
      ) : null}
      {invalidField ? null : stepError ? (
        <p role="alert" className="hs-feedback hs-feedback-error">
          <span aria-hidden="true">⚠</span> {stepError}
        </p>
      ) : serverError && !serverField ? (
        <p role="alert" className="hs-feedback hs-feedback-error">
          <span aria-hidden="true">⚠</span> {serverError}
        </p>
      ) : null}

      <div className="cp-form-actions flex flex-wrap items-center gap-2">
        {step > 0 && !reviewing ? (
          <button type="button" onClick={back} className="hs-btn hs-btn-secondary">
            Back
          </button>
        ) : null}
        {reviewing ? (
          <button type="button" onClick={() => setReviewing(false)} className="hs-btn hs-btn-secondary">
            Go back and edit
          </button>
        ) : null}

        {!last ? (
          <button type="button" onClick={next} disabled={Boolean(stopMessage)} className="hs-btn hs-btn-primary">
            Next
          </button>
        ) : register || reviewing ? (
          <Submit
            label={props.submitLabel}
            disabled={Boolean(stopMessage)}
            onBeforeSubmit={() => {
              const error = checkSections(sections);
              setStepError(error);
              return !error;
            }}
          />
        ) : (
          <button
            type="button"
            className="hs-btn hs-btn-primary"
            onClick={() => {
              const error = checkSections(sections);
              setStepError(error);
              if (!error) {
                setReviewing(true);
                requestAnimationFrame(() => {
                  formRef.current?.querySelector<HTMLElement>("[data-review-title]")?.focus({ preventScroll: true });
                  formRef.current?.scrollIntoView({ block: "start" });
                });
              }
            }}
          >
            Review before submitting
          </button>
        )}
        {register && (props as RegisterProps).draftAction ? (
          <button type="submit" formAction={draftFormAction} className="hs-btn hs-btn-secondary" disabled={savingDraft} aria-busy={savingDraft}>
            {savingDraft ? "Saving…" : "Save draft"}
          </button>
        ) : null}
      </div>
      {register && (props as RegisterProps).draftAction ? (
        draftState.error ? (
          <p role="alert" className="hs-feedback hs-feedback-error">
            <span aria-hidden="true">⚠</span> {draftState.error}
          </p>
        ) : draftState.ok ? (
          <p role="status" className="hs-feedback hs-feedback-ok">
            <span aria-hidden="true">✓</span> {draftState.ok}
          </p>
        ) : null
      ) : null}
    </form>
  );
}

function Submit({
  label,
  disabled,
  onBeforeSubmit,
}: {
  label: string;
  disabled: boolean;
  onBeforeSubmit: () => boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="hs-btn hs-btn-primary"
      disabled={pending || disabled}
      aria-busy={pending}
      onClick={(event) => {
        if (!onBeforeSubmit()) event.preventDefault();
      }}
    >
      {pending ? (
        <>
          <span className="hs-spinner" aria-hidden="true" />
          Sending…
        </>
      ) : (
        label
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

function SectionFields({
  section,
  members,
  read,
  maxBytes,
  team,
  savedFiles,
  onPick,
  invalidField,
  error,
}: {
  section: CSection;
  members: number;
  read: (name: string) => string;
  maxBytes: number;
  team: TeamSummary | null;
  savedFiles?: Record<string, string>;
  onPick: (name: string, value: string) => void;
  invalidField: string;
  error?: string;
}) {
  const questions = expandSection(section, members);
  const blocks: ReactNode[] = [];
  let currentMember: number | null = null;
  let group: ReactNode[] = [];

  const flush = () => {
    if (group.length === 0) return;
    if (currentMember !== null) {
      blocks.push(
        <div key={`member-${currentMember}`} className="space-y-5 rounded-2xl border border-line p-4 sm:p-5">
          <p className="text-sm font-bold text-brand-deep">
            Member {currentMember}
            {currentMember === 1 && !team ? <span className="ml-1 font-normal text-faint">· team representative</span> : null}
            {team && team.roster[currentMember - 1] ? (
              <span className="ml-1 font-normal text-faint">· {team.roster[currentMember - 1]}</span>
            ) : null}
          </p>
          {group}
        </div>,
      );
    } else {
      blocks.push(...group);
    }
    group = [];
  };

  for (const q of questions) {
    if (q.member !== currentMember) {
      flush();
      currentMember = q.member;
    }
    if (!isVisible(q, read)) continue;
    const name = fieldName(q.id);
    group.push(
      <div key={q.id} className={invalidField === name ? "cp-invalid" : undefined}>
        <Field q={q} maxBytes={maxBytes} team={team} initialValue={read(name)}
          receiptLink={read(name + "__link")} savedFile={savedFiles?.[q.id]} onPick={value => onPick(name, value)} />
        {invalidField === name && error && <p role="alert" className="mt-2 hs-feedback hs-feedback-error">{error}</p>}
      </div>,
    );
  }
  flush();

  if (section.memberQuestions && members === 0) {
    blocks.unshift(
      <p key="no-count" className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-muted">
        Choose how many members are on your team in Part A first.
      </p>,
    );
  }

  return <div className="space-y-6">{blocks}</div>;
}

function Label({ q, htmlFor }: { q: Concrete; htmlFor?: string }) {
  const inner = (
    <>
      <span className="cp-question text-sm font-semibold text-ink">{q.label}{q.required && <span aria-hidden="true" className="text-danger-strong">&nbsp;*</span>}</span>
      {q.required ? (
        <span className="sr-only"> (required)</span>
      ) : null}
    </>
  );
  return htmlFor ? (
    <label htmlFor={htmlFor} className="block">
      {inner}
    </label>
  ) : (
    <span className="block">{inner}</span>
  );
}

function Help({ q }: { q: Concrete }) {
  return q.help ? <p id={`help-${q.id}`} className="cp-help mt-1 text-xs text-faint">{q.help}</p> : null;
}

export function Field({ q, maxBytes, team, initialValue, savedFile, receiptLink, onPick }: {
  q: Concrete;
  maxBytes: number;
  team: TeamSummary | null;
  initialValue?: string;
  savedFile?: string;
  receiptLink?: string;
  onPick?: (value: string) => void;
}) {
  const name = fieldName(q.id);
  const id = `f-${q.id}`;
  const description = q.help ? `help-${q.id}` : undefined;

  switch (q.type) {
    case "display": {
      const value =
        q.display === "team_code"
          ? team?.code
          : q.display === "team_name"
            ? team?.name
            : team
              ? `${team.code} · ${team.roster.join(", ")}`
              : "";
      return (
        <div>
          <Label q={q} />
          <p className="mt-1.5 rounded-xl bg-surface-2 px-3 py-2 font-mono text-sm text-ink">{value}</p>
        </div>
      );
    }
    case "radio":
    case "member_count": {
      const options = q.type === "member_count" ? ["2", "3", "4"] : (q.options ?? []);
      return (
        <fieldset aria-describedby={description}>
          <legend>
            <Label q={q} />
          </legend>
          <Help q={q} />
          <div className="cp-choice-row mt-2.5">
            {options.map((option) => (
              <label
                key={option}
                className="cp-choice text-muted"
              >
                <input type="radio" name={name} value={option} defaultChecked={initialValue === option} className="accent-pink-500" />
                {option}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    case "dropdown":
      return (
        <div>
          <Label q={q} htmlFor={id} />
          <Help q={q} />
          <select id={id} name={name} className="hs-input mt-2.5" defaultValue={initialValue ?? ""} aria-describedby={description}>
            <option value="">Choose…</option>
            {(q.options ?? []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      );
    case "checkboxes":
      return <CheckboxesField q={q} name={name} initialValue={initialValue} />;
    case "member_select":
      return (
        <div>
          <Label q={q} htmlFor={id} />
          <Help q={q} />
          <select id={id} name={name} className="hs-input mt-2.5" defaultValue={initialValue ?? ""} aria-describedby={description}>
            <option value="">Choose…</option>
            {(team?.roster ?? []).map((member) => (
              <option key={member} value={member}>
                {member}
              </option>
            ))}
          </select>
        </div>
      );
    case "confirm":
      return (
        <div className="cp-confirm rounded-xl border border-line p-3">
          <p id={id + "-text"} className="text-sm text-ink">
            {q.label}
            {q.required ? <span className="text-danger-strong" aria-hidden="true">&nbsp;*</span> : null}
          </p>
          <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-brand-deep">
            <input type="checkbox" name={name} value="yes" defaultChecked={initialValue === "yes"}
              aria-required={q.required} aria-describedby={id + "-text"} className="accent-pink-500" />
            {q.confirmLabel ?? "I confirm"}
          </label>
        </div>
      );
    case "long_text":
      return (
        <div>
          <Label q={q} htmlFor={id} />
          <Help q={q} />
          <textarea id={id} name={name} rows={4} maxLength={5000} defaultValue={initialValue} aria-describedby={description} className="hs-input mt-2.5 resize-y" />
        </div>
      );
    case "document":
      return (
        <div>
          <Label q={q} htmlFor={id} />
          <Help q={q} />
          <FilePicker id={id} name={name} maxBytes={maxBytes} savedFile={savedFile} />
        </div>
      );
    case "proof":
      return <ProofField q={q} id={id} name={name} maxBytes={maxBytes} savedFile={savedFile} receiptLink={receiptLink} />;
    case "time":
      return (
        <div>
          <Label q={q} htmlFor={id} />
          <Help q={q} />
          <CompetitionTime id={id} name={name} label={q.label} initialValue={initialValue} onPick={onPick} required={q.required} />
        </div>
      );
    default: {
      const type =
        q.type === "email"
          ? "email"
          : q.type === "number"
            ? "number"
            : q.type === "date"
              ? "date"
              : q.type === "drive_folder"
                ? "url"
                : "text";
      const placeholder =
        q.type === "duration"
          ? "03:45"
          : q.type === "drive_folder"
            ? "https://drive.google.com/drive/folders/…"
            : undefined;
      return (
        <div>
          <Label q={q} htmlFor={id} />
          <Help q={q} />
          <input
            id={id}
            name={name}
            type={type}
            // A number question with an expected value is the fixed fee: filled in and locked.
            defaultValue={q.type === "number" && q.expect ? q.expect : initialValue}
            readOnly={q.type === "number" && !!q.expect}
            aria-describedby={description}
            inputMode={q.type === "duration" ? "numeric" : undefined}
            placeholder={placeholder}
            maxLength={q.type === "drive_folder" ? 1000 : 500}
            className="hs-input mt-2.5"
          />
        </div>
      );
    }
  }
}

/**
 * Tick any number. The ticks themselves are not form fields: one hidden input
 * carries the answer, joined the same way the server reads it.
 */
function CheckboxesField({ q, name, initialValue }: { q: Concrete; name: string; initialValue?: string }) {
  const [picked, setPicked] = useState<string[]>(() => initialValue?.split(CHECKBOX_SEPARATOR).filter(Boolean) ?? []);
  const hidden = useRef<HTMLInputElement>(null);
  const options = q.options ?? [];
  // Written straight away so the form's own change handler reads the new answer.
  const toggle = (option: string, on: boolean) => {
    const next = on ? [...picked, option] : picked.filter((o) => o !== option);
    if (hidden.current) hidden.current.value = options.filter((o) => next.includes(o)).join(CHECKBOX_SEPARATOR);
    setPicked(next);
  };
  return (
    <fieldset>
      <legend>
        <Label q={q} />
      </legend>
      <Help q={q} />
      <input ref={hidden} type="hidden" name={name} defaultValue={initialValue ?? ""} />
      <div className="mt-2.5 space-y-1.5">
        {options.map((option) => (
          <label
            key={option}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted transition hover:bg-tint/60"
          >
            <input
              type="checkbox"
              checked={picked.includes(option)}
              onChange={(e) => toggle(option, e.target.checked)}
              className="accent-pink-500"
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ProofField({ q, id, name, maxBytes, savedFile, receiptLink }: {
  q: Concrete; id: string; name: string; maxBytes: number; savedFile?: string; receiptLink?: string;
}) {
  const mode = q.proofMode ?? "either";
  const [method, setMethod] = useState<"upload" | "link">(mode === "link" || (mode === "either" && receiptLink) ? "link" : "upload");
  return (
    <div>
      <Label q={q} htmlFor={method === "upload" ? id : `${id}-link`} />
      <Help q={q} />
      {mode === "either" ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="How to provide it">
          {(["upload", "link"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={method === m}
              onClick={() => setMethod(m)}
              className="hs-chip-toggle"
              aria-pressed={method === m}
            >
              {m === "upload" ? "Upload a photo or PDF" : "Paste a receipt link"}
            </button>
          ))}
        </div>
      ) : null}
      {method === "upload" ? (
        <FilePicker id={id} name={name} maxBytes={maxBytes} savedFile={savedFile} readSlipQr />
      ) : (
        <input
          id={`${id}-link`}
          name={`${name}__link`}
          defaultValue={receiptLink}
          type="url"
          placeholder="https://…"
          maxLength={1000}
          className="hs-input mt-2.5"
        />
      )}
    </div>
  );
}

/**
 * One photo or PDF. Large photos from a phone are shrunk in the browser before
 * they are sent (longest side 2000px, JPEG), so four members' documents and a
 * payment slip fit comfortably in one registration. HEIC is sent as it is:
 * most browsers cannot decode it, and the server accepts it.
 */
function FilePicker({ id, name, maxBytes, savedFile, readSlipQr }: {
  id: string; name: string; maxBytes: number; savedFile?: string; readSlipQr?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [qrNote, setQrNote] = useState("");
  const [file, setFile] = useState<{ name: string; size: number; preview: string | null } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => () => {
    if (file?.preview) URL.revokeObjectURL(file.preview);
  }, [file]);

  const onChange = async () => {
    const input = inputRef.current;
    const picked = input?.files?.[0];
    setError("");
    if (!input || !picked) {
      setFile(null);
      return;
    }
    let chosen = picked;
    if (/^image\/(jpeg|png|webp)$/.test(picked.type) && picked.size > 1_200_000) {
      setBusy(true);
      const smaller = await shrinkImage(picked).catch(() => null);
      setBusy(false);
      if (smaller && smaller.size < picked.size) {
        const transfer = new DataTransfer();
        transfer.items.add(smaller);
        input.files = transfer.files;
        chosen = smaller;
      }
    }
    if (chosen.size > maxBytes) {
      setError(`That file is ${formatBytes(chosen.size)}. The limit is ${formatBytes(maxBytes)}.`);
    }
    setFile({
      name: chosen.name,
      size: chosen.size,
      preview: chosen.type.startsWith("image/") ? URL.createObjectURL(chosen) : null,
    });
    input.form?.dispatchEvent(new Event("change", { bubbles: true }));
    if (readSlipQr) {
      setQrNote("");
      const note = await fillReferenceFromSlip(chosen, input.form).catch(() => "");
      setQrNote(note);
    }
  };

  return (
    <div className="cp-file mt-2.5">
      {savedFile && !file && (
        <p className="mb-2 break-words text-sm text-ink" role="status">
          <strong>Attached</strong> · {savedFile}
        </p>
      )}
      <label
        htmlFor={id}
        className="block cursor-pointer rounded-xl border-2 border-dashed border-line px-4 py-5 text-center transition hover:border-brand"
      >
        <span className="text-sm text-muted">
          {file || savedFile ? "Replace file" : "Choose a photo or PDF"}
        </span>
        <span className="mt-1 block text-xs text-faint">
          One file, up to {formatBytes(maxBytes)}. Photos: PNG, JPG, GIF, WebP, AVIF, HEIC.
        </span>
      </label>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="file"
        accept="image/*,.heic,.avif,application/pdf,.pdf"
        className="sr-only"
        onChange={onChange}
      />
      {busy ? <p className="mt-1.5 text-xs text-faint">Making the photo smaller…</p> : null}
      {qrNote ? (
        <p role="status" className="mt-1.5 text-xs text-muted">
          {qrNote}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-danger-strong">
          {error}
        </p>
      ) : null}
      {file ? (
        <div className="mt-2 flex items-center gap-3 rounded-lg border border-line p-2">
          {file.preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={file.preview} alt="" className="h-14 w-14 rounded object-cover" />
          ) : (
            <span className="text-2xl" aria-hidden="true">
              📄
            </span>
          )}
          <span className="min-w-0 truncate text-xs text-muted">
            {file.name} · {formatBytes(file.size)}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** The question the slip QR's transaction reference goes into. */
const REFERENCE_QUESTION = "E-E05";

/**
 * Reads the QR on a bank slip in the browser (no upload, no AI) and puts its
 * transaction reference into the reference question, if that is still empty.
 * Returns a short line for the team. Staff see the full check later.
 */
async function fillReferenceFromSlip(file: File, form: HTMLFormElement | null): Promise<string> {
  if (!file.type.startsWith("image/")) return "";
  const { default: jsQR } = await import("jsqr");
  const bitmap = await createImageBitmap(file);
  let found = "";
  for (const size of [1600, 1000, 2400]) {
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    found = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: "attemptBoth" })?.data ?? "";
    if (found) break;
  }
  bitmap.close();
  if (!found) return "We could not read a QR code on this slip. That is fine, staff will check it by hand.";
  const qr = parseSlipQr(found);
  if (!qr.slipFormat || !qr.checksumOk) return "The QR on this image is not a bank slip QR. Please upload the slip from your banking app.";
  const field = form?.elements.namedItem(fieldName(REFERENCE_QUESTION));
  if (field instanceof HTMLInputElement && !field.value.trim()) {
    field.value = qr.transRef;
    form?.dispatchEvent(new Event("change", { bubbles: true }));
  }
  return `Slip QR read: ${qr.bankName}, reference ${qr.transRef}.`;
}

async function shrinkImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.85),
  );
  const base = file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
}

// ---------------------------------------------------------------------------
// Payment, review and receipt
// ---------------------------------------------------------------------------

function PaymentDetails({ payment, info }: { payment: PaymentPanel; info?: InfoDocs | null }) {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-tint/40 p-4 text-sm">
      <p className="font-semibold text-ink">Pay {payment.expectedFee || "599"} THB</p>
      {payment.paymentInstructions ? (
        <div className="hs-prose hs-prose-compact" dangerouslySetInnerHTML={md(payment.paymentInstructions)} />
      ) : null}
      <dl className="grid gap-1 text-muted sm:grid-cols-[auto_1fr] sm:gap-x-4">
        {payment.payeeName ? (
          <>
            <dt className="text-faint">Payee</dt>
            <dd className="font-semibold text-ink">{payment.payeeName}</dd>
          </>
        ) : null}
        {payment.bankName ? (
          <>
            <dt className="text-faint">Bank</dt>
            <dd>{payment.bankName}</dd>
          </>
        ) : null}
        {payment.accountNumber ? (
          <>
            <dt className="text-faint">Account number</dt>
            <dd className="font-mono">{payment.accountNumber}</dd>
          </>
        ) : null}
        {payment.promptPayId ? (
          <>
            <dt className="text-faint">PromptPay</dt>
            <dd className="font-mono">{payment.promptPayId}</dd>
          </>
        ) : null}
      </dl>
      {payment.paymentQr || payment.paymentImages.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {[payment.paymentQr, ...payment.paymentImages]
            .filter(Boolean)
            .map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={src}
                alt={`Payment detail ${i + 1}`}
                className="max-h-[36rem] max-w-full rounded-lg border border-line bg-white object-contain p-1"
              />
            ))}
        </div>
      ) : null}
      {info?.refund ? <InfoButtons info={info} show={["refund"]} /> : null}
    </div>
  );
}

function ReviewPanel({
  roundOne,
  values,
  sections,
  members,
  team,
  deadlineText,
}: {
  roundOne: boolean;
  values: Values;
  sections: CSection[];
  members: number;
  team: TeamSummary;
  deadlineText?: string;
}) {
  const read = (name: string) => values[name] ?? "";
  const rows = sections
    .flatMap((s) => expandSection(s, members))
    .filter((q) => isVisible(q, read) && q.type !== "confirm" && q.type !== "display");

  return (
    <div className="space-y-4 rounded-2xl border-2 border-brand p-4 sm:p-5">
      <p className="text-lg font-bold text-ink" tabIndex={-1} data-review-title>Check before you submit</p>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-faint">Team ID</dt>
          <dd className="font-mono font-semibold text-ink">{team.code}</dd>
        </div>
        <div>
          <dt className="text-faint">Team name</dt>
          <dd className="text-ink">{team.name}</dd>
        </div>
        {rows.map((q) => (
          <div key={q.id}>
            <dt className="text-faint">{q.label}</dt>
            <dd className="break-all text-ink">{read(fieldName(q.id)) || "—"}</dd>
          </div>
        ))}
        {deadlineText ? (
          <div>
            <dt className="text-faint">Deadline</dt>
            <dd className="text-ink">{deadlineText}</dd>
          </div>
        ) : null}
      </dl>
      <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">
        {roundOne
          ? "You may resubmit corrections before the deadline. Keep the folder and sharing settings unchanged after that."
          : "Check each member’s details before confirming. You cannot edit the confirmation after submission."}
      </p>
    </div>
  );
}

function RegistrationReceipt({ done }: { done: NonNullable<RegisterState["done"]> }) {
  const [copied, setCopied] = useState(false);
  const html = useMemo(() => md(done.receipt), [done.receipt]);
  return (
    <div role="status" className="space-y-5">
      <p className="text-4xl" aria-hidden="true">✓</p>
      <p className="text-sm text-faint">Team ID</p>
      <p className="-mt-4 font-mono text-3xl font-bold text-brand-deep">{done.teamCode}</p>
      <div className="hs-prose hs-prose-compact" dangerouslySetInnerHTML={html} />
      <div className="space-y-2 rounded-2xl border border-line p-4">
        <p className="text-sm font-semibold text-ink">Your team&apos;s private link</p>
        <p className="text-xs text-muted">
          Save this link to return to Part F and submit your Round 1 work. Keep it private.
          {done.emailed ? " We also emailed it to Member 1." : ""}
        </p>
        <p className="break-all rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs text-ink">{done.continueUrl}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="hs-btn hs-btn-secondary"
            onClick={() => {
              void navigator.clipboard?.writeText(done.continueUrl).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
          <a href={done.continueUrl} className="hs-btn hs-btn-primary">
            Continue to Round 1 submission
          </a>
        </div>
      </div>
      <div className="space-y-2 rounded-2xl border border-line p-4" data-line-group>
        <p className="text-sm font-semibold text-ink">Join the KMIDS Hackathon 2027 LINE group</p>
        <p className="text-xs text-muted">
          Updates and reminders are posted here. Consent forms open after the organizers confirm your registration, and
          we email the link to every member.
        </p>
        <a href={LINE_GROUP_URL} target="_blank" rel="noopener noreferrer" className="hs-btn hs-btn-secondary">
          Open the LINE group
        </a>
      </div>
    </div>
  );
}
