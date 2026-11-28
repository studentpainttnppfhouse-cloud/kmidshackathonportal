"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RichTextArea } from "@/components/rich-text-area";
import { Feedback } from "@/components/form-bits";
import { createCampaign, previewAudience, type EmailState } from "@/lib/actions/email";
import type { TemplateOption } from "@/components/email/composer";

const REGISTRATION = [
  ["registered", "Registered"],
  ["accepted", "Accepted"],
  ["rejected", "Rejected"],
  ["withdrawn", "Withdrawn"],
] as const;
const PAYMENT = [
  ["not_required", "Not required"],
  ["pending", "Pending"],
  ["verified", "Verified"],
  ["flagged", "Flagged"],
] as const;

type Audience = {
  kind: "group";
  workflowId?: string;
  track?: "internal" | "external";
  registrationStatus?: string[];
  paymentStatus?: string[];
  finalist?: boolean;
  roundOne?: "submitted" | "not_submitted";
};

function newKey(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

export function BulkBuilder({ workflows, templates }: { workflows: { id: string; label: string }[]; templates: TemplateOption[] }) {
  const router = useRouter();
  const [workflowId, setWorkflowId] = useState("");
  const [track, setTrack] = useState("");
  const [registration, setRegistration] = useState<string[]>([]);
  const [payment, setPayment] = useState<string[]>([]);
  const [finalist, setFinalist] = useState("");
  const [roundOne, setRoundOne] = useState("");
  const [preview, setPreview] = useState<EmailState | null>(null);
  const [previewing, startPreview] = useTransition();
  const [reviewing, setReviewing] = useState(false);
  const [key, setKey] = useState("");
  const [subject, setSubject] = useState("");
  const [state, action, sending] = useActionState<EmailState, FormData>(createCampaign, {});
  const formRef = useRef<HTMLFormElement | null>(null);
  const handled = useRef<EmailState | null>(null);

  useEffect(() => setKey(newKey()), []);

  const audience: Audience = {
    kind: "group",
    ...(workflowId ? { workflowId } : {}),
    ...(track ? { track: track as "internal" | "external" } : {}),
    ...(registration.length ? { registrationStatus: registration } : {}),
    ...(payment.length ? { paymentStatus: payment } : {}),
    ...(finalist ? { finalist: finalist === "yes" } : {}),
    ...(roundOne ? { roundOne: roundOne as "submitted" | "not_submitted" } : {}),
  };

  // Any change to the audience makes the old count wrong.
  const touch = () => {
    setPreview(null);
    setReviewing(false);
  };
  const toggle = (list: string[], set: (v: string[]) => void, value: string) => {
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
    touch();
  };

  useEffect(() => {
    if (!state.ok || state.error || handled.current === state) return;
    handled.current = state;
    formRef.current?.reset();
    setSubject("");
    setPreview(null);
    setReviewing(false);
    setKey(newKey());
    router.refresh();
  }, [state, router]);

  const count = preview && !preview.error ? (preview.count ?? 0) : null;

  const insertTemplate = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    if (t.subject) setSubject(t.subject);
    const el = document.getElementById("bulk-body") as HTMLTextAreaElement | null;
    if (!el) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    setter?.call(el, el.value.trim() ? `${el.value.trim()}\n\n${t.body}` : t.body);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4" aria-labelledby="aud-h">
        <h3 id="aud-h" className="hs-h3">1. Who gets it</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="hs-label" htmlFor="aud-workflow">Competition form</label>
            <select id="aud-workflow" className="hs-input" value={workflowId} onChange={(e) => { setWorkflowId(e.target.value); touch(); }}>
              <option value="">All forms</option>
              {workflows.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
            </select>
          </div>
          <div>
            <label className="hs-label" htmlFor="aud-track">Track</label>
            <select id="aud-track" className="hs-input" value={track} onChange={(e) => { setTrack(e.target.value); touch(); }}>
              <option value="">Both tracks</option>
              <option value="internal">Internal</option>
              <option value="external">External</option>
            </select>
          </div>
          <fieldset>
            <legend className="hs-label">Registration status</legend>
            <div className="flex flex-wrap gap-2">
              {REGISTRATION.map(([value, label]) => (
                <label key={value} className="hs-chip">
                  <input type="checkbox" checked={registration.includes(value)} onChange={() => toggle(registration, setRegistration, value)} /> {label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">Leave all unticked for every status.</p>
          </fieldset>
          <fieldset>
            <legend className="hs-label">Payment status</legend>
            <div className="flex flex-wrap gap-2">
              {PAYMENT.map(([value, label]) => (
                <label key={value} className="hs-chip">
                  <input type="checkbox" checked={payment.includes(value)} onChange={() => toggle(payment, setPayment, value)} /> {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="hs-label" htmlFor="aud-finalist">Finalists</label>
            <select id="aud-finalist" className="hs-input" value={finalist} onChange={(e) => { setFinalist(e.target.value); touch(); }}>
              <option value="">Everyone</option>
              <option value="yes">Finalists only</option>
              <option value="no">Not finalists</option>
            </select>
          </div>
          <div>
            <label className="hs-label" htmlFor="aud-r1">Round 1</label>
            <select id="aud-r1" className="hs-input" value={roundOne} onChange={(e) => { setRoundOne(e.target.value); touch(); }}>
              <option value="">Any</option>
              <option value="submitted">Submitted</option>
              <option value="not_submitted">Not submitted</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="hs-btn hs-btn-secondary"
            disabled={previewing}
            onClick={() =>
              startPreview(async () => {
                setReviewing(false);
                setPreview(await previewAudience(audience));
              })
            }
          >
            {previewing ? "Counting…" : "Preview audience"}
          </button>
          {preview?.error ? <p role="alert" className="text-sm text-danger-strong">{preview.error}</p> : null}
        </div>

        {count !== null && preview ? (
          <div className="rounded-2xl border-2 border-edge bg-surface-2 p-4 text-sm" role="status">
            <p>
              <b>{count}</b> {count === 1 ? "person" : "people"} will get this email.
              {preview.suppressed ? ` ${preview.suppressed} more are left out because they unsubscribed or their address bounced.` : ""}
            </p>
            {preview.sample?.length ? (
              <ul className="mt-2 space-y-0.5 text-muted">
                {preview.sample.map((s) => (
                  <li key={s.email}>
                    {s.name ?? s.email}{s.name ? ` (${s.email})` : ""}{s.teamCode ? `, ${s.teamCode}` : ""}
                  </li>
                ))}
                {count > preview.sample.length ? <li>and {count - preview.sample.length} more</li> : null}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      <form ref={formRef} action={action} className="space-y-4" aria-labelledby="msg-h">
        <h3 id="msg-h" className="hs-h3">2. The message</h3>
        <input type="hidden" name="audience" value={JSON.stringify(audience)} />
        <input type="hidden" name="idempotencyKey" value={key} />
        <input type="hidden" name="confirmCount" value={count ?? ""} />

        {templates.length ? (
          <div>
            <label className="hs-label" htmlFor="bulk-tpl">Template</label>
            <select id="bulk-tpl" className="hs-input" defaultValue="" onChange={(e) => { insertTemplate(e.target.value); e.target.value = ""; }}>
              <option value="">Insert a template…</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        ) : null}
        <div>
          <label className="hs-label" htmlFor="bulk-subject">Subject</label>
          <input id="bulk-subject" name="subject" className="hs-input" maxLength={300} required value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div>
          <label className="hs-label" htmlFor="bulk-body">Message</label>
          <RichTextArea id="bulk-body" name="markdown" rows={12} maxLength={50000} label="Message" />
          <p className="mt-1 text-xs text-muted">
            Tokens: <code>{"{{name}}"}</code> is the person&apos;s name, <code>{"{{team}}"}</code> is the team name and <code>{"{{teamCode}}"}</code> is the team code. They also work in the subject.
            Every email has an unsubscribe link.
          </p>
        </div>

        <Feedback state={state} />

        <h3 className="hs-h3">3. Check and send</h3>
        {count === null ? (
          <p className="text-sm text-muted">Preview the audience first, so you know how many people this reaches.</p>
        ) : !reviewing ? (
          <button type="button" className="hs-btn hs-btn-secondary" onClick={() => setReviewing(true)} disabled={count === 0}>
            Review before sending
          </button>
        ) : (
          <div className="space-y-3 rounded-2xl border-2 border-warn-edge bg-warn-soft p-4 text-sm text-warn-strong" role="alertdialog" aria-label="Confirm bulk email">
            <p>
              This sends one private email to each of <b>{count}</b> {count === 1 ? "person" : "people"}. You cannot take it back once it is sent.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="hs-btn hs-btn-primary" disabled={sending || !key}>
                {sending ? "Queueing…" : `Send to ${count} ${count === 1 ? "person" : "people"}`}
              </button>
              <button type="button" className="hs-btn hs-btn-ghost" onClick={() => setReviewing(false)}>Go back</button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
