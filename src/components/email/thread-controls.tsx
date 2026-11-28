"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Feedback } from "@/components/form-bits";
import { addNote, assignThread, markThreadRead, setThreadStatus, type NoteState } from "@/lib/actions/email-workflow";
import { cancelCampaign, deleteDraft, deleteTemplate } from "@/lib/actions/email";

/** Marks a conversation as read when it is opened, and again when new mail arrives while it is open. */
export function MarkRead({ threadId, lastMessageAt }: { threadId: string; lastMessageAt: string }) {
  useEffect(() => {
    void markThreadRead(threadId);
  }, [threadId, lastMessageAt]);
  return null;
}

type Staff = { id: string; name: string };

export function AssignControl({ threadId, assigneeId, meId, staff }: { threadId: string; assigneeId: string | null; meId: string; staff: Staff[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<NoteState>({});

  const run = (userId: string | null) =>
    start(async () => {
      const result = await assignThread(threadId, userId);
      setMessage(result);
      router.refresh();
    });

  return (
    <div className="space-y-2">
      <label className="hs-label" htmlFor="assign-select">Assigned to</label>
      <select
        id="assign-select"
        className="hs-input"
        value={assigneeId ?? ""}
        disabled={pending}
        onChange={(e) => run(e.target.value || null)}
      >
        <option value="">Nobody</option>
        {staff.map((s) => (
          <option key={s.id} value={s.id}>{s.id === meId ? `${s.name} (me)` : s.name}</option>
        ))}
      </select>
      {assigneeId !== meId ? (
        <button type="button" className="hs-btn hs-btn-secondary w-full" disabled={pending} onClick={() => run(meId)}>
          Assign to me
        </button>
      ) : null}
      <Feedback state={message} />
    </div>
  );
}

export function StatusControl({ threadId, status }: { threadId: string; status: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<NoteState>({});
  const next = status === "resolved" ? "open" : "resolved";
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={`hs-btn w-full ${status === "resolved" ? "hs-btn-secondary" : "hs-btn-primary"}`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMessage(await setThreadStatus(threadId, next));
            router.refresh();
          })
        }
      >
        {status === "resolved" ? "Reopen conversation" : "Mark as resolved"}
      </button>
      <Feedback state={message} />
    </div>
  );
}

export function NoteForm({ threadId }: { threadId: string }) {
  const [state, action, pending] = useActionState<NoteState, FormData>(addNote, {});
  const ref = useRef<HTMLFormElement | null>(null);
  const handled = useRef<NoteState | null>(null);
  useEffect(() => {
    if (state.ok && handled.current !== state) {
      handled.current = state;
      ref.current?.reset();
    }
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2">
      <input type="hidden" name="threadId" value={threadId} />
      <label className="hs-label" htmlFor="note-body">Add an internal note</label>
      <textarea id="note-body" name="body" rows={3} maxLength={5000} required className="hs-input" placeholder="Only staff can see this. It is never emailed." />
      <Feedback state={state} />
      <button type="submit" className="hs-btn hs-btn-secondary" disabled={pending}>
        {pending ? "Adding…" : "Add note"}
      </button>
    </form>
  );
}

export function DeleteDraftButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="hs-btn hs-btn-danger"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await deleteDraft(id);
          router.refresh();
        })
      }
    >
      Delete
    </button>
  );
}

export function CancelCampaignButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className="hs-btn hs-btn-danger"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Stop this campaign? Emails that are not sent yet will not go out.")) return;
          start(async () => {
            const result = await cancelCampaign(id);
            setError(result.error ?? "");
            router.refresh();
          });
        }}
      >
        {pending ? "Cancelling…" : "Cancel"}
      </button>
      {error ? <span role="alert" className="text-xs text-danger-strong">{error}</span> : null}
    </span>
  );
}

export function DeleteTemplateButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className="hs-btn hs-btn-danger"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Delete this template?")) return;
          start(async () => {
            const result = await deleteTemplate(id);
            setError(result.error ?? "");
            router.refresh();
          });
        }}
      >
        Delete
      </button>
      {error ? <span role="alert" className="text-xs text-danger-strong">{error}</span> : null}
    </span>
  );
}
