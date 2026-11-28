"use client";

import { useActionState, useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { renderMarkdown } from "@/lib/markdown";
import { RichTextArea } from "@/components/rich-text-area";
import { Feedback } from "@/components/form-bits";
import { deleteDraft, replyToThread, saveDraft, startConversation, type EmailState } from "@/lib/actions/email";
import { previewTokens, relativeTime, repliedByOther } from "@/lib/email/view";
import { RecipientPicker, type TeamOption } from "@/components/email/recipients";

export type TemplateOption = { id: string; name: string; subject: string; body: string };

type Props = {
  mode: "reply" | "new";
  meId: string;
  threadId?: string;
  participant?: { name: string | null; email: string; teamName?: string | null; teamCode?: string | null };
  templates: TemplateOption[];
  draft?: { id: string; subject: string; body: string; to: string[] } | null;
  /** Who last replied on this conversation, from the server. Updates when the page refreshes. */
  latestReply?: { at: string | null; byId: string | null; byName: string | null };
  teams?: TeamOption[];
  presetTeamId?: string;
};

const MAX_BYTES = 10 * 1024 * 1024;
const EMPTY: EmailState = {};

function newKey(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

function setTextarea(id: string, value: string) {
  const el = document.getElementById(id) as HTMLTextAreaElement | null;
  if (!el) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function readTextarea(id: string): string {
  return (document.getElementById(id) as HTMLTextAreaElement | null)?.value ?? "";
}

export function Composer(props: Props) {
  const { mode, meId, threadId, participant, templates, draft, latestReply, teams = [], presetTeamId } = props;
  const router = useRouter();
  const uid = useId();
  const bodyId = `composer-body-${uid.replace(/:/g, "")}`;
  const formRef = useRef<HTMLFormElement | null>(null);

  const [key, setKey] = useState("");
  const [draftId, setDraftId] = useState(draft?.id ?? "");
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [team, setTeam] = useState<TeamOption | null>(null);
  const [baseline] = useState<string | null>(() => latestReply?.at ?? null);

  const [sendState, sendAction, sending] = useActionState<EmailState, FormData>(
    mode === "reply" ? replyToThread : startConversation,
    EMPTY,
  );
  const [draftState, draftAction, savingDraft] = useActionState<EmailState, FormData>(saveDraft, EMPTY);

  useEffect(() => setKey(newKey()), []);

  useEffect(() => {
    if (draftState.draftId) setDraftId(draftState.draftId);
  }, [draftState]);

  // After a successful send: clear the form, take a new key, and move on.
  const handled = useRef<EmailState | null>(null);
  useEffect(() => {
    if (!sendState.ok || sendState.error || handled.current === sendState) return;
    handled.current = sendState;
    formRef.current?.reset();
    setTextarea(bodyId, "");
    setSubject("");
    setFiles([]);
    setPreview(null);
    setConfirmed(false);
    setKey(newKey());
    if (draftId) {
      void deleteDraft(draftId);
      setDraftId("");
    }
    if (mode === "new") {
      if (sendState.threadId) router.push(`/email/${sendState.threadId}`);
      else router.push("/email?tab=sent");
    } else {
      router.refresh();
    }
  }, [sendState, bodyId, draftId, mode, router]);

  const conflict = mode === "reply" && latestReply ? repliedByOther(baseline, latestReply, meId) : false;
  const conflictAt = latestReply?.at ?? null;
  useEffect(() => setConfirmed(false), [conflictAt]);

  const total = files.reduce((n, f) => n + f.size, 0);
  const tooBig = total > MAX_BYTES;

  const insertTemplate = useCallback(
    (id: string) => {
      const t = templates.find((x) => x.id === id);
      if (!t) return;
      if (mode === "new" && t.subject) setSubject(t.subject);
      const current = readTextarea(bodyId).trim();
      setTextarea(bodyId, current ? `${current}\n\n${t.body}` : t.body);
    },
    [templates, mode, bodyId],
  );

  const showPreview = () => {
    const source = readTextarea(bodyId);
    const filled = previewTokens(source, {
      name: participant?.name ?? null,
      team: participant?.teamName ?? team?.name ?? null,
      teamCode: participant?.teamCode ?? team?.code ?? null,
    });
    setPreview(renderMarkdown(filled, { breaks: true }));
  };

  const needConfirm = conflict && !confirmed;

  return (
    <form ref={formRef} action={sendAction} className="space-y-4" aria-label={mode === "reply" ? "Reply" : "New message"}>
      <input type="hidden" name="idempotencyKey" value={key} />
      {threadId ? <input type="hidden" name="threadId" value={threadId} /> : null}
      {draftId ? <input type="hidden" name="draftId" value={draftId} /> : null}

      {conflict && latestReply ? (
        <div className="rounded-2xl border-2 border-warn-edge bg-warn-soft px-4 py-3 text-sm text-warn-strong" role="alert">
          <b>{latestReply.byName ?? "Someone"} replied {latestReply.at ? relativeTime(latestReply.at) : "just now"}.</b>{" "}
          Read their reply above before you send. Your message will go out as well.
        </div>
      ) : null}

      {mode === "new" ? (
        <>
          <RecipientPicker teams={teams} initialTo={draft?.to ?? []} initialTeamId={presetTeamId} onName={setTeam} />
          <div>
            <label className="hs-label" htmlFor={`${bodyId}-subject`}>Subject</label>
            <input
              id={`${bodyId}-subject`}
              name="subject"
              className="hs-input"
              maxLength={300}
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
        </>
      ) : null}

      {templates.length ? (
        <div>
          <label className="hs-label" htmlFor={`${bodyId}-tpl`}>Template</label>
          <select
            id={`${bodyId}-tpl`}
            className="hs-input"
            defaultValue=""
            onChange={(e) => {
              insertTemplate(e.target.value);
              e.target.value = "";
            }}
          >
            <option value="">Insert a template…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
      ) : null}

      <div>
        <label className="hs-label" htmlFor={bodyId}>Message</label>
        <RichTextArea id={bodyId} name="markdown" rows={mode === "reply" ? 7 : 10} defaultValue={draft?.body ?? ""} maxLength={50000} label="Message" />
        <p className="mt-1 text-xs text-muted">
          You can use {"{{name}}"}, {"{{team}}"} and {"{{teamCode}}"}. They are filled in when the email is sent.
        </p>
      </div>

      <div>
        <label className="hs-label" htmlFor={`${bodyId}-files`}>Attachments</label>
        <input
          id={`${bodyId}-files`}
          type="file"
          name="attachments"
          multiple
          className="hs-input"
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
        />
        {files.length ? (
          <p className={`mt-1 text-xs ${tooBig ? "text-danger-strong" : "text-muted"}`}>
            {files.length} {files.length === 1 ? "file" : "files"}, {(total / 1024 / 1024).toFixed(1)} MB.
            {tooBig ? " Attachments can be 10 MB in total." : ""}
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted">Up to 10 files and 10 MB in total.</p>
        )}
      </div>

      {preview !== null ? (
        <div className="rounded-2xl border-2 border-edge bg-surface-2 p-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">How the email will look</p>
            <button type="button" className="hs-btn hs-btn-ghost" onClick={() => setPreview(null)}>Close preview</button>
          </div>
          {mode === "new" && subject ? <p className="mb-2 text-sm"><b>Subject:</b> {subject}</p> : null}
          <div className="hs-prose" dangerouslySetInnerHTML={{ __html: preview || "<p><em>Nothing written yet.</em></p>" }} />
          <p className="mt-2 text-xs text-muted">A short footer with our support address is added when it is sent.</p>
        </div>
      ) : null}

      <Feedback state={sendState} />
      <Feedback state={draftState} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type={needConfirm ? "button" : "submit"}
          className="hs-btn hs-btn-primary"
          disabled={sending || !key || tooBig}
          aria-busy={sending}
          onClick={needConfirm ? () => setConfirmed(true) : undefined}
        >
          {sending ? (
            <>
              <span className="hs-spinner" aria-hidden="true" /> Sending…
            </>
          ) : needConfirm ? (
            "Send anyway"
          ) : mode === "reply" ? (
            "Send reply"
          ) : (
            "Send message"
          )}
        </button>
        <button type="button" className="hs-btn hs-btn-secondary" onClick={showPreview}>Preview</button>
        <button type="submit" formAction={draftAction} className="hs-btn hs-btn-secondary" disabled={savingDraft} formNoValidate>
          {savingDraft ? "Saving…" : "Save draft"}
        </button>
      </div>
    </form>
  );
}
