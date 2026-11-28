"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { RichTextArea } from "@/components/rich-text-area";
import { Feedback } from "@/components/form-bits";
import { saveTemplate, sendTestEmail, type EmailState } from "@/lib/actions/email";
import { useState } from "react";

export function TemplateEditor({
  template,
  onDone,
}: {
  template?: { id: string; name: string; subject: string; body: string };
  onDone?: () => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<EmailState, FormData>(saveTemplate, {});
  const ref = useRef<HTMLFormElement | null>(null);
  const handled = useRef<EmailState | null>(null);
  const suffix = template?.id ?? "new";

  useEffect(() => {
    if (!state.ok || state.error || handled.current === state) return;
    handled.current = state;
    if (!template) {
      ref.current?.reset();
      const el = document.getElementById(`tpl-body-${suffix}`) as HTMLTextAreaElement | null;
      if (el) el.value = "";
    }
    router.refresh();
    onDone?.();
  }, [state, template, suffix, router, onDone]);

  return (
    <form ref={ref} action={action} className="space-y-3">
      {template ? <input type="hidden" name="templateId" value={template.id} /> : null}
      <div>
        <label className="hs-label" htmlFor={`tpl-name-${suffix}`}>Name</label>
        <input id={`tpl-name-${suffix}`} name="name" className="hs-input" maxLength={120} required defaultValue={template?.name ?? ""} />
      </div>
      <div>
        <label className="hs-label" htmlFor={`tpl-subject-${suffix}`}>Subject</label>
        <input id={`tpl-subject-${suffix}`} name="subject" className="hs-input" maxLength={300} defaultValue={template?.subject ?? ""} />
      </div>
      <div>
        <label className="hs-label" htmlFor={`tpl-body-${suffix}`}>Message</label>
        <RichTextArea id={`tpl-body-${suffix}`} name="markdown" rows={9} maxLength={50000} defaultValue={template?.body ?? ""} label="Template" />
        <p className="mt-1 text-xs text-muted">Tokens: {"{{name}}"}, {"{{team}}"}, {"{{teamCode}}"}.</p>
      </div>
      <Feedback state={state} />
      <button type="submit" className="hs-btn hs-btn-primary" disabled={pending}>
        {pending ? "Saving…" : template ? "Save changes" : "Save template"}
      </button>
    </form>
  );
}

export function TemplateRow({ template, children }: { template: { id: string; name: string; subject: string; body: string }; children?: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{template.name}</p>
          {template.subject ? <p className="text-sm text-muted">Subject: {template.subject}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="hs-btn hs-btn-secondary" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            {editing ? "Close" : "Edit"}
          </button>
          {children}
        </div>
      </div>
      {editing ? (
        <div className="mt-3">
          <TemplateEditor template={template} onDone={() => setEditing(false)} />
        </div>
      ) : (
        <p className="mt-2 line-clamp-2 whitespace-pre-line text-sm text-muted">{template.body}</p>
      )}
    </li>
  );
}

export function TestEmailForm() {
  const [state, action, pending] = useActionState<EmailState, FormData>(sendTestEmail, {});
  const [key, setKey] = useState("");
  const handled = useRef<EmailState | null>(null);
  useEffect(() => {
    try {
      setKey(crypto.randomUUID());
    } catch {
      setKey(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
    }
  }, []);
  useEffect(() => {
    if (state.ok && !state.error && handled.current !== state) {
      handled.current = state;
      try {
        setKey(crypto.randomUUID());
      } catch {
        setKey(`${Date.now()}`);
      }
    }
  }, [state]);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="idempotencyKey" value={key} />
      <div>
        <label className="hs-label" htmlFor="test-to">Send the test to</label>
        <input id="test-to" name="to" type="email" required className="hs-input" placeholder="you@example.com" autoComplete="email" />
        <p className="mt-1 text-xs text-muted">Use an organizer&apos;s own address only. Never send a test to a participant.</p>
      </div>
      <Feedback state={state} />
      <button type="submit" className="hs-btn hs-btn-primary" disabled={pending || !key}>
        {pending ? "Sending…" : "Send a test email"}
      </button>
    </form>
  );
}
