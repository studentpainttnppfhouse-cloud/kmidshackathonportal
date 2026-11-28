"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireViewer } from "@/lib/authorize";
import { canEmail, type EmailOp, type Viewer } from "@/lib/policy";
import { rateLimit, retryMessage, RULES } from "@/lib/rate-limit";
import { teamRecipients } from "@/lib/email/recipients";
import { assignableStaff } from "@/lib/email/queries";

/**
 * The staff side of a conversation: who has it, whether it is done, notes,
 * and the read marker. Every action re-checks `canEmail` itself. Notes live in
 * EmailNote only and are never part of an outgoing message.
 */

export type NoteState = { ok?: string; error?: string };

async function guard(op: EmailOp): Promise<{ viewer: Viewer } | { error: string }> {
  const viewer = await requireViewer();
  if (!canEmail(viewer, op)) {
    await audit(viewer.id, "email.denied", { type: "email", detail: `Tried to ${op} email without permission`, result: "denied" });
    return { error: "You do not have permission to do that." };
  }
  const limit = rateLimit(`email-flow:${viewer.id}`, RULES.write);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  return { viewer };
}

function refresh(threadId: string) {
  revalidatePath("/email");
  revalidatePath(`/email/${threadId}`);
}

/** Gives a conversation to someone, or to nobody (`null`). */
export async function assignThread(threadId: string, userId: string | null): Promise<NoteState> {
  const g = await guard("reply");
  if ("error" in g) return { error: g.error };
  const thread = await db.emailThread.findUnique({ where: { id: String(threadId).slice(0, 40) }, select: { id: true, assigneeId: true } });
  if (!thread) return { error: "That conversation no longer exists." };
  if (userId) {
    const staff = await assignableStaff();
    if (!staff.some((s) => s.id === userId)) return { error: "That person cannot use email." };
  }
  if (thread.assigneeId === (userId ?? null)) return { ok: "Already set." };
  await db.emailThread.update({ where: { id: thread.id }, data: { assigneeId: userId } });
  await audit(g.viewer.id, "email.assign", {
    type: "email_thread",
    id: thread.id,
    detail: userId ? (userId === g.viewer.id ? "Took the conversation" : `Assigned to ${userId}`) : "Removed the assignee",
  });
  refresh(thread.id);
  return { ok: userId ? "Assigned." : "Unassigned." };
}

export async function setThreadStatus(threadId: string, status: "open" | "resolved"): Promise<NoteState> {
  const g = await guard("reply");
  if ("error" in g) return { error: g.error };
  if (status !== "open" && status !== "resolved") return { error: "Choose open or resolved." };
  const thread = await db.emailThread.findUnique({ where: { id: String(threadId).slice(0, 40) }, select: { id: true, status: true } });
  if (!thread) return { error: "That conversation no longer exists." };
  if (thread.status === status) return { ok: "Already set." };
  await db.emailThread.update({ where: { id: thread.id }, data: { status } });
  await audit(g.viewer.id, status === "resolved" ? "email.resolve" : "email.reopen", { type: "email_thread", id: thread.id });
  refresh(thread.id);
  return { ok: status === "resolved" ? "Marked as resolved." : "Reopened." };
}

/** Fields: threadId, body. The note is for staff only and is never emailed. */
export async function addNote(_prev: NoteState, formData: FormData): Promise<NoteState> {
  const g = await guard("reply");
  if ("error" in g) return { error: g.error };
  const threadId = String(formData.get("threadId") ?? "").slice(0, 40);
  const body = String(formData.get("body") ?? "").trim().slice(0, 5001);
  if (!body) return { error: "Write the note first." };
  if (body.length > 5000) return { error: "That note is too long." };
  const thread = await db.emailThread.findUnique({ where: { id: threadId }, select: { id: true } });
  if (!thread) return { error: "That conversation no longer exists." };
  const note = await db.emailNote.create({ data: { threadId, authorId: g.viewer.id, body } });
  await audit(g.viewer.id, "email.note", { type: "email_thread", id: threadId, detail: `Added a note (${note.id})` });
  refresh(threadId);
  return { ok: "Note added." };
}

/** Marks a conversation as read for the person who opened it. */
export async function markThreadRead(threadId: string): Promise<NoteState> {
  const g = await guard("view");
  if ("error" in g) return { error: g.error };
  const id = String(threadId).slice(0, 40);
  const thread = await db.emailThread.findUnique({ where: { id }, select: { id: true, lastMessageAt: true } });
  if (!thread) return { error: "That conversation no longer exists." };
  const existing = await db.emailThreadRead.findUnique({ where: { threadId_userId: { threadId: id, userId: g.viewer.id } } });
  if (existing && existing.readAt.getTime() >= thread.lastMessageAt.getTime()) return { ok: "Already read." };
  const readAt = new Date();
  await db.emailThreadRead.upsert({
    where: { threadId_userId: { threadId: id, userId: g.viewer.id } },
    create: { threadId: id, userId: g.viewer.id, readAt },
    update: { readAt },
  });
  revalidatePath("/email");
  return { ok: "Marked as read." };
}

/** For the Compose page: how many people a team email would reach. */
export async function countTeamRecipients(teamId: string): Promise<{ count: number; error?: string }> {
  const g = await guard("view");
  if ("error" in g) return { count: 0, error: g.error };
  const list = await teamRecipients(String(teamId).slice(0, 40));
  return { count: list.length };
}
