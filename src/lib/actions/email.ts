"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireViewer } from "@/lib/authorize";
import { canEmail, type EmailOp, type Viewer } from "@/lib/policy";
import { rateLimit, retryMessage, RULES } from "@/lib/rate-limit";
import { mailEnabled } from "@/lib/mail";
import { applyTokens, subjectWithTokens, messageIdHeader, supportFrom, type Personalization } from "@/lib/email/render";
import { MAX_ADDRESSES, parseAddresses, resolveAudience, splitAddressList, type Audience, type Recipient } from "@/lib/email/recipients";
import { MAX_ATTACHMENT_BYTES, processQueue, queueMessage, totalBytes, type StoredFile } from "@/lib/email/outbox";
import { deriveIdempotencyKey, newId, newReplyToken } from "@/lib/email/tokens";

/**
 * Staff email: replies, new conversations, drafts, bulk campaigns, templates.
 * Every action re-checks `canEmail` itself. A hidden button is not a permission.
 */

export type EmailState = {
  ok?: string;
  error?: string;
  messageId?: string;
  threadId?: string;
  threadIds?: string[];
  campaignId?: string;
  draftId?: string;
  templateId?: string;
  count?: number;
  suppressed?: number;
  sample?: { email: string; name: string | null; teamCode: string | null }[];
};

const MAX_BODY = 50_000;
const MAX_FILES = 10;
const MAX_CAMPAIGN = 5000;
const MAX_CONVERSATION_ADDRESSES = 20;

async function guard(op: EmailOp, rule: keyof typeof RULES = "write"): Promise<{ viewer: Viewer } | { error: string }> {
  const viewer = await requireViewer();
  if (!canEmail(viewer, op)) {
    await audit(viewer.id, "email.denied", { type: "email", detail: `Tried to ${op} email without permission`, result: "denied" });
    return { error: "You do not have permission to do that." };
  }
  const limit = rateLimit(`email-${rule}:${viewer.id}`, RULES[rule]);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  return { viewer };
}

function text(formData: FormData, name: string, max = 10_000): string {
  return String(formData.get(name) ?? "").trim().slice(0, max);
}

function clientKey(formData: FormData): string {
  const key = text(formData, "idempotencyKey", 100);
  return key || newId();
}

async function readFiles(formData: FormData): Promise<{ files: StoredFile[] } | { error: string }> {
  const raw = formData.getAll("attachments").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (raw.length > MAX_FILES) return { error: `Attach at most ${MAX_FILES} files.` };
  const files: StoredFile[] = [];
  for (const f of raw) files.push({ name: f.name, type: f.type, bytes: Buffer.from(await f.arrayBuffer()) });
  if (totalBytes(files) > MAX_ATTACHMENT_BYTES) return { error: "Attachments can be 10 MB in total." };
  return { files };
}

function kick(): void {
  try {
    after(async () => {
      await processQueue({ limit: 50, deadlineMs: 20_000 }).catch((err) => console.error("[email] queue run failed:", err));
    });
  } catch {
    // Outside a request: the dispatcher will pick it up.
  }
}

function sendReady(): string | null {
  return mailEnabled() ? null : "Email sending is not set up yet. Ask an admin to add the Resend key.";
}

function reSubject(subject: string): string {
  const base = subject.replace(/^(\s*re:\s*)+/i, "").trim() || "(no subject)";
  return `Re: ${base}`.slice(0, 300);
}

async function personalizationFor(r: { name?: string | null; teamId?: string | null; teamName?: string | null; teamCode?: string | null }): Promise<Personalization> {
  let { teamName, teamCode } = r;
  if (r.teamId && (!teamName || !teamCode)) {
    const team = await db.competitionTeam.findUnique({ where: { id: r.teamId }, select: { teamName: true, teamCode: true } });
    teamName = team?.teamName ?? teamName;
    teamCode = team?.teamCode ?? teamCode;
  }
  return { name: r.name, team: teamName, teamCode };
}

// ---------------------------------------------------------------------------
// Reply
// ---------------------------------------------------------------------------

async function doReply(
  viewer: Viewer,
  input: { threadId: string; markdown: string; files: StoredFile[]; key: string },
): Promise<EmailState> {
  const existing = await db.emailMessage.findUnique({ where: { idempotencyKey: input.key }, select: { id: true, threadId: true } });
  if (existing) return { ok: "Already sent.", messageId: existing.id, threadId: existing.threadId ?? undefined };

  if (!input.markdown) return { error: "Write a message first." };
  if (input.markdown.length > MAX_BODY) return { error: "That message is too long." };

  const thread = await db.emailThread.findUnique({
    where: { id: input.threadId },
    include: { messages: { select: { direction: true, messageIdHeader: true, references: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!thread) return { error: "That conversation no longer exists." };

  const withIds = thread.messages.filter((m) => m.messageIdHeader);
  const lastInbound = [...withIds].reverse().find((m) => m.direction === "in") ?? withIds[withIds.length - 1];
  const chain = withIds.map((m) => m.messageIdHeader as string).slice(-10);
  const inReplyTo = lastInbound?.messageIdHeader ?? null;
  const references = chain.length ? chain.join(" ") : null;

  const p = await personalizationFor({ name: thread.participantName, teamId: thread.teamId });
  const { id } = await queueMessage({
    threadId: thread.id,
    to: thread.participantEmail,
    subject: reSubject(subjectWithTokens(thread.subject, p)),
    bodyMarkdown: applyTokens(input.markdown, p),
    inReplyTo,
    references,
    sentById: viewer.id,
    idempotencyKey: input.key,
    files: input.files,
  });

  const now = new Date();
  await db.emailThread.update({
    where: { id: thread.id },
    data: { lastStaffReplyById: viewer.id, lastStaffReplyAt: now, lastDirection: "out", lastMessageAt: now },
  });
  await audit(viewer.id, "email.reply", { type: "email_thread", id: thread.id, detail: "Replied to a conversation" });
  revalidatePath("/email");
  kick();
  return { ok: "Sent.", messageId: id, threadId: thread.id };
}

/** Fields: threadId, markdown, attachments (files), idempotencyKey. */
export async function replyToThread(_prev: EmailState, formData: FormData): Promise<EmailState> {
  const g = await guard("reply");
  if ("error" in g) return { error: g.error };
  const notReady = sendReady();
  if (notReady) return { error: notReady };
  const files = await readFiles(formData);
  if ("error" in files) return { error: files.error };
  return doReply(g.viewer, { threadId: text(formData, "threadId", 40), markdown: text(formData, "markdown", MAX_BODY + 1), files: files.files, key: clientKey(formData) });
}

// ---------------------------------------------------------------------------
// New conversations
// ---------------------------------------------------------------------------

async function doStart(
  viewer: Viewer,
  input: { recipients: Recipient[]; subject: string; markdown: string; files: StoredFile[]; key: string },
): Promise<EmailState> {
  if (!input.subject) return { error: "Add a subject." };
  if (!input.markdown) return { error: "Write a message first." };
  if (input.markdown.length > MAX_BODY) return { error: "That message is too long." };
  if (input.recipients.length === 0) return { error: "There is nobody to send this to." };

  const threadIds: string[] = [];
  let firstMessageId: string | undefined;
  for (const r of input.recipients) {
    const key = deriveIdempotencyKey(input.key, r.email);
    const already = await db.emailMessage.findUnique({ where: { idempotencyKey: key }, select: { id: true, threadId: true } });
    if (already) {
      if (already.threadId) threadIds.push(already.threadId);
      firstMessageId ??= already.id;
      continue;
    }
    const p = await personalizationFor(r);
    const subject = subjectWithTokens(input.subject, p);
    const now = new Date();
    const thread = await db.emailThread.create({
      data: {
        mailbox: "support",
        kind: "conversation",
        subject,
        participantEmail: r.email,
        participantName: r.name,
        teamId: r.teamId,
        replyToken: newReplyToken(),
        lastMessageAt: now,
        lastDirection: "out",
        lastStaffReplyById: viewer.id,
        lastStaffReplyAt: now,
      },
    });
    const { id } = await queueMessage({
      threadId: thread.id,
      to: r.email,
      subject,
      bodyMarkdown: applyTokens(input.markdown, p),
      sentById: viewer.id,
      idempotencyKey: key,
      files: input.files,
    });
    threadIds.push(thread.id);
    firstMessageId ??= id;
  }

  await audit(viewer.id, "email.start", { type: "email", detail: `Started ${threadIds.length} conversation(s)` });
  revalidatePath("/email");
  kick();
  return {
    ok: threadIds.length === 1 ? "Sent." : `Sent to ${threadIds.length} people. Each gets their own private message.`,
    threadId: threadIds[0],
    threadIds,
    messageId: firstMessageId,
  };
}

async function recipientsFromForm(formData: FormData): Promise<{ recipients: Recipient[] } | { error: string }> {
  const teamId = text(formData, "teamId", 40);
  if (teamId) {
    const { recipients } = await resolveAudience({ kind: "team", teamId }, { forBulk: false });
    if (recipients.length === 0) return { error: "That team has no email addresses we can use." };
    return { recipients };
  }
  const { valid, invalid } = parseAddresses(splitAddressList(text(formData, "to", 5000)));
  if (invalid.length) return { error: `These do not look like email addresses: ${invalid.slice(0, 3).join(", ")}.` };
  if (valid.length === 0) return { error: "Add at least one email address." };
  if (valid.length > MAX_CONVERSATION_ADDRESSES) return { error: `Send to at most ${MAX_CONVERSATION_ADDRESSES} people at once.` };
  const { recipients } = await resolveAudience({ kind: "addresses", emails: valid }, { forBulk: false });
  if (recipients.length === 0) return { error: "Those addresses cannot receive email right now." };
  return { recipients };
}

/** Fields: to (addresses, comma or line separated) OR teamId; subject, markdown, attachments (files), idempotencyKey. */
export async function startConversation(_prev: EmailState, formData: FormData): Promise<EmailState> {
  const g = await guard("send");
  if ("error" in g) return { error: g.error };
  const notReady = sendReady();
  if (notReady) return { error: notReady };
  const r = await recipientsFromForm(formData);
  if ("error" in r) return { error: r.error };
  const files = await readFiles(formData);
  if ("error" in files) return { error: files.error };
  return doStart(g.viewer, {
    recipients: r.recipients,
    subject: text(formData, "subject", 300),
    markdown: text(formData, "markdown", MAX_BODY + 1),
    files: files.files,
    key: clientKey(formData),
  });
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

async function ownDraft(viewer: Viewer, id: string) {
  const draft = await db.emailMessage.findUnique({ where: { id } });
  if (!draft || draft.status !== "draft" || draft.direction !== "out") return null;
  if (draft.sentById !== viewer.id && !canEmail(viewer, "settings")) return null;
  return draft;
}

/** Fields: draftId (optional, to update), threadId (optional), to, subject, markdown. */
export async function saveDraft(_prev: EmailState, formData: FormData): Promise<EmailState> {
  const g = await guard("reply");
  if ("error" in g) return { error: g.error };
  const { viewer } = g;
  const draftId = text(formData, "draftId", 40);
  const threadId = text(formData, "threadId", 40) || null;
  const markdown = text(formData, "markdown", MAX_BODY + 1);
  const subject = text(formData, "subject", 300);
  if (markdown.length > MAX_BODY) return { error: "That message is too long." };

  let to: string[] = parseAddresses(splitAddressList(text(formData, "to", 5000))).valid.slice(0, MAX_CONVERSATION_ADDRESSES);
  if (threadId) {
    const thread = await db.emailThread.findUnique({ where: { id: threadId }, select: { participantEmail: true, subject: true } });
    if (!thread) return { error: "That conversation no longer exists." };
    to = [thread.participantEmail];
  }

  const data = {
    threadId,
    toAddresses: to,
    subject: subject || "(no subject)",
    bodyMarkdown: markdown,
  };
  if (draftId) {
    const draft = await ownDraft(viewer, draftId);
    if (!draft) return { error: "That draft is gone." };
    await db.emailMessage.update({ where: { id: draftId }, data });
    return { ok: "Draft saved.", draftId };
  }
  const id = newId();
  await db.emailMessage.create({
    data: { id, direction: "out", status: "draft", fromAddress: "support@kmidshackportal.com", fromName: null, sentById: viewer.id, ...data },
  });
  return { ok: "Draft saved.", draftId: id };
}

export async function deleteDraft(id: string): Promise<EmailState> {
  const g = await guard("reply");
  if ("error" in g) return { error: g.error };
  const draft = await ownDraft(g.viewer, id);
  if (!draft) return { error: "That draft is gone." };
  await db.emailMessage.deleteMany({ where: { id, status: "draft" } });
  revalidatePath("/email");
  return { ok: "Draft deleted." };
}

/** Fields: draftId, idempotencyKey. Sends the saved draft, then removes it. */
export async function sendDraft(_prev: EmailState, formData: FormData): Promise<EmailState> {
  const g = await guard("send");
  if ("error" in g) return { error: g.error };
  const notReady = sendReady();
  if (notReady) return { error: notReady };
  const { viewer } = g;
  const draftId = text(formData, "draftId", 40);
  const draft = await ownDraft(viewer, draftId);
  if (!draft) return { error: "That draft is gone." };

  const key = clientKey(formData);
  const markdown = (draft.bodyMarkdown ?? "").trim();
  let result: EmailState;
  if (draft.threadId) {
    result = await doReply(viewer, { threadId: draft.threadId, markdown, files: [], key });
  } else {
    const to = (Array.isArray(draft.toAddresses) ? (draft.toAddresses as unknown[]) : []).map(String);
    if (to.length === 0) return { error: "Add a recipient before sending." };
    const { recipients } = await resolveAudience({ kind: "addresses", emails: to }, { forBulk: false });
    result = await doStart(viewer, { recipients, subject: draft.subject, markdown, files: [], key });
  }
  if (!result.error) await db.emailMessage.deleteMany({ where: { id: draftId, status: "draft" } });
  return result;
}

// ---------------------------------------------------------------------------
// Bulk
// ---------------------------------------------------------------------------

const audienceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("addresses"), emails: z.array(z.string().max(254)).max(MAX_ADDRESSES) }),
  z.object({ kind: z.literal("team"), teamId: z.string().min(1).max(40) }),
  z.object({
    kind: z.literal("group"),
    workflowId: z.string().max(40).optional(),
    track: z.enum(["internal", "external"]).optional(),
    registrationStatus: z.array(z.string().max(16)).max(10).optional(),
    paymentStatus: z.array(z.string().max(16)).max(10).optional(),
    finalist: z.boolean().optional(),
    roundOne: z.enum(["submitted", "not_submitted"]).optional(),
  }),
]);

function parseAudience(value: unknown): Audience | null {
  const raw = typeof value === "string" ? safeJson(value) : value;
  const parsed = audienceSchema.safeParse(raw);
  return parsed.success ? (parsed.data as Audience) : null;
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** Counts who would get a bulk email. `audience` is an object or its JSON string. */
export async function previewAudience(audience: unknown): Promise<EmailState> {
  const g = await guard("bulk");
  if ("error" in g) return { error: g.error };
  const parsed = parseAudience(audience);
  if (!parsed) return { error: "That audience is not valid." };
  const { recipients, suppressedCount } = await resolveAudience(parsed, { forBulk: true });
  return {
    count: recipients.length,
    suppressed: suppressedCount,
    sample: recipients.slice(0, 5).map((r) => ({ email: r.email, name: r.name, teamCode: r.teamCode })),
  };
}

/** Fields: audience (JSON), subject, markdown, confirmCount (must equal the preview count), idempotencyKey. */
export async function createCampaign(_prev: EmailState, formData: FormData): Promise<EmailState> {
  const g = await guard("bulk", "notify");
  if ("error" in g) return { error: g.error };
  const notReady = sendReady();
  if (notReady) return { error: notReady };
  const { viewer } = g;

  const audience = parseAudience(text(formData, "audience", 20_000));
  if (!audience) return { error: "That audience is not valid." };
  const subject = text(formData, "subject", 300);
  const markdown = text(formData, "markdown", MAX_BODY + 1);
  if (!subject) return { error: "Add a subject." };
  if (!markdown) return { error: "Write a message first." };
  if (markdown.length > MAX_BODY) return { error: "That message is too long." };

  const { recipients } = await resolveAudience(audience, { forBulk: true });
  if (recipients.length === 0) return { error: "Nobody matches that audience." };
  if (recipients.length > MAX_CAMPAIGN) return { error: `That is more than ${MAX_CAMPAIGN} people. Narrow the audience.` };
  const confirm = Number(formData.get("confirmCount"));
  if (!Number.isInteger(confirm) || confirm !== recipients.length) {
    return { error: `The audience changed. It is now ${recipients.length} people. Check it and confirm again.`, count: recipients.length };
  }

  const key = clientKey(formData);
  const probe = await db.emailMessage.findUnique({ where: { idempotencyKey: deriveIdempotencyKey(key, recipients[0].email) }, select: { campaignId: true } });
  if (probe?.campaignId) return { ok: "Already queued.", campaignId: probe.campaignId, count: recipients.length };

  const campaignId = newId();
  await db.emailCampaign.create({
    data: {
      id: campaignId,
      mailbox: "support",
      subject,
      bodyMarkdown: markdown,
      audience: audience as object,
      status: "queued",
      recipientCount: recipients.length,
      createdById: viewer.id,
    },
  });

  const from = supportFrom();
  const fromAddress = (from.match(/<([^>]+)>/)?.[1] ?? from).toLowerCase();
  const fromName = from.match(/^"?([^"<]*?)"?\s*</)?.[1]?.trim() || null;
  const now = new Date();
  for (let i = 0; i < recipients.length; i += 200) {
    const chunk = recipients.slice(i, i + 200);
    const rows = await Promise.all(
      chunk.map(async (r) => {
        const p = await personalizationFor(r);
        return { r, p, threadId: newId(), messageId: newId() };
      }),
    );
    await db.emailThread.createMany({
      data: rows.map(({ r, p, threadId }) => ({
        id: threadId,
        mailbox: "support",
        kind: "broadcast",
        subject: subjectWithTokens(subject, p),
        participantEmail: r.email,
        participantName: r.name,
        teamId: r.teamId,
        replyToken: newReplyToken(),
        lastMessageAt: now,
        lastDirection: "out",
        lastStaffReplyById: viewer.id,
        lastStaffReplyAt: now,
        campaignId,
      })),
    });
    await db.emailMessage.createMany({
      data: rows.map(({ r, p, threadId, messageId }) => ({
        id: messageId,
        threadId,
        direction: "out",
        status: "queued",
        fromAddress,
        fromName,
        toAddresses: [r.email],
        subject: subjectWithTokens(subject, p),
        bodyMarkdown: applyTokens(markdown, p),
        messageIdHeader: messageIdHeader(messageId),
        idempotencyKey: deriveIdempotencyKey(key, r.email),
        sentById: viewer.id,
        campaignId,
        nextAttemptAt: now,
      })),
    });
  }

  await audit(viewer.id, "email.campaign.create", { type: "email_campaign", id: campaignId, detail: `Queued ${recipients.length} emails: ${subject.slice(0, 80)}` });
  revalidatePath("/email");
  kick();
  return { ok: `Queued for ${recipients.length} people.`, campaignId, count: recipients.length };
}

export async function cancelCampaign(id: string): Promise<EmailState> {
  const g = await guard("bulk");
  if ("error" in g) return { error: g.error };
  const campaign = await db.emailCampaign.findUnique({ where: { id } });
  if (!campaign) return { error: "That campaign no longer exists." };
  const cancelled = await db.emailMessage.updateMany({
    where: { campaignId: id, status: "queued" },
    data: { status: "failed", error: "cancelled", nextAttemptAt: null },
  });
  const failed = await db.emailMessage.count({ where: { campaignId: id, status: { in: ["failed", "suppressed"] } } });
  await db.emailCampaign.update({ where: { id }, data: { status: "cancelled", failedCount: failed } });
  await audit(g.viewer.id, "email.campaign.cancel", { type: "email_campaign", id, detail: `Cancelled ${cancelled.count} unsent emails` });
  revalidatePath("/email");
  return { ok: `Cancelled. ${cancelled.count} emails were not sent.`, campaignId: id, count: cancelled.count };
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

/** Fields: templateId (optional, to edit), name, subject, markdown. */
export async function saveTemplate(_prev: EmailState, formData: FormData): Promise<EmailState> {
  const g = await guard("send");
  if ("error" in g) return { error: g.error };
  const { viewer } = g;
  const name = text(formData, "name", 120);
  const subject = text(formData, "subject", 300);
  const markdown = text(formData, "markdown", MAX_BODY + 1);
  if (!name) return { error: "Give the template a name." };
  if (!markdown) return { error: "Write the template text first." };
  if (markdown.length > MAX_BODY) return { error: "That template is too long." };

  const templateId = text(formData, "templateId", 40);
  if (templateId) {
    const existing = await db.emailTemplate.findUnique({ where: { id: templateId } });
    if (!existing) return { error: "That template is gone." };
    if (existing.createdById !== viewer.id && !canEmail(viewer, "settings")) return { error: "Only the author or an admin can edit this template." };
    await db.emailTemplate.update({ where: { id: templateId }, data: { name, subject, bodyMarkdown: markdown } });
    await audit(viewer.id, "email.template.save", { type: "email_template", id: templateId, detail: name });
    return { ok: "Template saved.", templateId };
  }
  const created = await db.emailTemplate.create({ data: { name, subject, bodyMarkdown: markdown, createdById: viewer.id } });
  await audit(viewer.id, "email.template.save", { type: "email_template", id: created.id, detail: name });
  return { ok: "Template saved.", templateId: created.id };
}

export async function deleteTemplate(id: string): Promise<EmailState> {
  const g = await guard("send");
  if ("error" in g) return { error: g.error };
  const existing = await db.emailTemplate.findUnique({ where: { id } });
  if (!existing) return { error: "That template is gone." };
  if (existing.createdById !== g.viewer.id && !canEmail(g.viewer, "settings")) {
    return { error: "Only the author or an admin can delete this template." };
  }
  await db.emailTemplate.delete({ where: { id } });
  await audit(g.viewer.id, "email.template.delete", { type: "email_template", id, detail: existing.name });
  revalidatePath("/email");
  return { ok: "Template deleted." };
}

// ---------------------------------------------------------------------------
// Test email
// ---------------------------------------------------------------------------

/** Fields: to (one address), idempotencyKey. Replies come back into a normal thread. */
export async function sendTestEmail(_prev: EmailState, formData: FormData): Promise<EmailState> {
  const g = await guard("settings", "notify");
  if ("error" in g) return { error: g.error };
  const notReady = sendReady();
  if (notReady) return { error: notReady };
  const { valid } = parseAddresses([text(formData, "to", 254)]);
  if (valid.length !== 1) return { error: "Type one valid email address." };
  const recipients: Recipient[] = [{ email: valid[0], name: null, teamId: null, teamCode: null, teamName: null }];
  return doStart(g.viewer, {
    recipients,
    subject: "Test email from the KMIDS Hack Portal",
    markdown:
      "This is a test message from the KMIDS Hack Portal.\n\nNothing is wrong. An admin sent it to check that email works.\n\nReply to this message to check that replies reach the portal.",
    files: [],
    key: clientKey(formData),
  });
}
