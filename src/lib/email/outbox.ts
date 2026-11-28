import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { CHUNK_BYTES, safeFileName, safeMimeType } from "@/lib/attachments";
import { sendOne } from "@/lib/email/resend";
import { messageIdHeader, parseFrom, renderPersonalised, replyToAddress, supportFrom, type FooterKind } from "@/lib/email/render";
import { newId, unsubscribeUrl } from "@/lib/email/tokens";

/** The outbox: queued EmailMessage rows, worked by `processQueue`. */

export const MAX_ATTEMPTS = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const BACKOFF_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
const STALE_SENDING_MS = 5 * 60_000;

/** Wait before the next try, given how many attempts have been made (1-based). */
export function backoffMs(attempts: number): number {
  return BACKOFF_MS[Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1];
}

export type StoredFile = { name: string; type: string; bytes: Buffer };

export type QueueInput = {
  id?: string;
  threadId: string | null;
  to: string;
  subject: string;
  /** Already personalised. */
  bodyMarkdown: string;
  from?: string;
  inReplyTo?: string | null;
  references?: string | null;
  campaignId?: string | null;
  sentById: string | null;
  idempotencyKey: string;
  files?: StoredFile[];
};

export function totalBytes(files: { bytes: Buffer }[]): number {
  return files.reduce((n, f) => n + f.bytes.byteLength, 0);
}

export async function storeMessageAttachments(messageId: string, files: StoredFile[], uploadedById: string): Promise<void> {
  for (const file of files) {
    const name = safeFileName(file.name);
    const attachment = await db.attachment.create({
      data: {
        parentType: "email_message",
        parentId: messageId,
        name,
        mimeType: safeMimeType(file.type, name),
        size: file.bytes.byteLength,
        checksum: createHash("sha256").update(file.bytes).digest("hex"),
        storage: "db",
        departmentId: null,
        uploadedById,
      },
      select: { id: true },
    });
    for (let offset = 0, idx = 0; offset < file.bytes.byteLength; offset += CHUNK_BYTES, idx += 1) {
      await db.attachmentChunk.create({
        data: { attachmentId: attachment.id, idx, bytes: file.bytes.subarray(offset, Math.min(offset + CHUNK_BYTES, file.bytes.byteLength)) },
      });
    }
  }
}

async function loadAttachments(messageId: string): Promise<{ filename: string; content: string }[]> {
  const rows = await db.attachment.findMany({
    where: { parentType: "email_message", parentId: messageId, deletedAt: null },
    include: { chunks: { orderBy: { idx: "asc" }, select: { bytes: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((a) => ({
    filename: a.name,
    content: Buffer.concat(a.chunks.map((c) => Buffer.from(c.bytes))).toString("base64"),
  }));
}

export function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
}

/** Creates one outbound message in the queue. The same idempotency key returns the same row. */
export async function queueMessage(input: QueueInput): Promise<{ id: string; existing: boolean }> {
  const found = await db.emailMessage.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true } });
  if (found) return { id: found.id, existing: true };

  const id = input.id ?? newId();
  const from = parseFrom(input.from ?? supportFrom());
  const hasFiles = Boolean(input.files?.length);
  try {
    await db.emailMessage.create({
      data: {
        id,
        threadId: input.threadId,
        direction: "out",
        // Held as a draft until its attachments are stored, so a worker cannot send it early.
        status: hasFiles ? "draft" : "queued",
        fromAddress: from.address,
        fromName: from.name,
        toAddresses: [input.to.toLowerCase()],
        subject: input.subject.slice(0, 300),
        bodyMarkdown: input.bodyMarkdown,
        messageIdHeader: messageIdHeader(id),
        inReplyTo: input.inReplyTo ?? null,
        references: input.references ?? null,
        idempotencyKey: input.idempotencyKey,
        sentById: input.sentById,
        campaignId: input.campaignId ?? null,
        nextAttemptAt: new Date(),
      },
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      const again = await db.emailMessage.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { id: true } });
      if (again) return { id: again.id, existing: true };
    }
    throw err;
  }

  if (hasFiles) {
    await storeMessageAttachments(id, input.files!, input.sentById ?? "");
    await db.emailMessage.update({ where: { id }, data: { status: "queued", nextAttemptAt: new Date() } });
  }
  return { id, existing: false };
}

// ---------------------------------------------------------------------------
// Working the queue
// ---------------------------------------------------------------------------

export type QueueReport = { claimed: number; sent: number; retried: number; failed: number; suppressed: number; more: boolean };

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ratePerSecond(): number {
  const n = Number(process.env.RESEND_RATE_PER_SEC);
  return Number.isFinite(n) && n > 0 ? n : 2;
}

async function refreshCampaign(campaignId: string): Promise<void> {
  const [sent, failed, pending] = await Promise.all([
    db.emailMessage.count({ where: { campaignId, status: { in: ["sent", "delivered", "delayed", "bounced", "complained"] } } }),
    db.emailMessage.count({ where: { campaignId, status: { in: ["failed", "suppressed"] } } }),
    db.emailMessage.count({ where: { campaignId, status: { in: ["queued", "sending"] } } }),
  ]);
  const campaign = await db.emailCampaign.findUnique({ where: { id: campaignId }, select: { status: true } });
  if (!campaign || campaign.status === "cancelled") {
    await db.emailCampaign.updateMany({ where: { id: campaignId }, data: { sentCount: sent, failedCount: failed } });
    return;
  }
  await db.emailCampaign.update({
    where: { id: campaignId },
    data: { sentCount: sent, failedCount: failed, status: pending === 0 ? "done" : "sending" },
  });
}

type Outcome = "sent" | "retried" | "failed" | "suppressed";

async function sendClaimed(id: string): Promise<Outcome> {
  const message = await db.emailMessage.findUnique({ where: { id }, include: { thread: true } });
  if (!message) return "failed";

  const finish = async (data: Prisma.EmailMessageUpdateManyMutationInput, outcome: Outcome): Promise<Outcome> => {
    await db.emailMessage.updateMany({ where: { id, status: "sending" }, data });
    if (message.campaignId) await refreshCampaign(message.campaignId).catch(() => undefined);
    return outcome;
  };

  const to = (Array.isArray(message.toAddresses) ? (message.toAddresses as unknown[]) : []).map(String)[0];
  if (!to) return finish({ status: "failed", error: "No recipient." }, "failed");

  const footer: FooterKind = message.thread ? (message.thread.kind === "broadcast" ? "bulk" : "conversation") : "automated";

  const suppression = await db.emailSuppression.findUnique({ where: { email: to } });
  if (suppression) {
    const blocked = footer === "bulk" || suppression.reason === "bounce" || suppression.reason === "complaint";
    if (blocked) return finish({ status: "suppressed", error: `Not sent: address is suppressed (${suppression.reason}).` }, "suppressed");
  }

  let html = message.bodyHtml;
  let text = message.bodyText;
  const headers: Record<string, string> = {};
  if (message.messageIdHeader) headers["Message-ID"] = message.messageIdHeader;
  if (message.inReplyTo) headers["In-Reply-To"] = message.inReplyTo;
  if (message.references) headers["References"] = message.references;

  if (!html || !text) {
    const unsub = footer === "bulk" ? unsubscribeUrl(to) : null;
    if (unsub) {
      headers["List-Unsubscribe"] = `<${unsub}>, <mailto:support@kmidshackportal.com?subject=unsubscribe>`;
      headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    }
    const rendered = renderPersonalised(message.bodyMarkdown ?? "", footer, unsub);
    html = rendered.html;
    text = rendered.text;
  } else if (footer === "bulk") {
    const unsub = unsubscribeUrl(to);
    if (unsub) {
      headers["List-Unsubscribe"] = `<${unsub}>`;
      headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    }
  }

  let attachments: { filename: string; content: string }[] = [];
  try {
    attachments = await loadAttachments(id);
  } catch (err) {
    return finish({ status: "failed", error: `Could not read attachments: ${err instanceof Error ? err.message : "unknown"}` }, "failed");
  }

  const from = message.fromName ? `${message.fromName} <${message.fromAddress}>` : message.fromAddress;
  const result = await sendOne({
    from,
    to: [to],
    replyTo: message.thread ? replyToAddress(message.thread.replyToken) : undefined,
    subject: message.subject,
    html,
    text,
    headers,
    attachments,
    idempotencyKey: message.idempotencyKey ?? message.id,
  });

  if (result.ok) {
    // The webhook can only learn this id after we do, but record it first anyway.
    await db.emailMessage.update({ where: { id }, data: { providerId: result.id } }).catch(() => undefined);
    return finish({ status: "sent", sentAt: new Date(), error: null, nextAttemptAt: null }, "sent");
  }

  if (result.retryable && message.attempts < MAX_ATTEMPTS) {
    return finish(
      { status: "queued", error: result.error, nextAttemptAt: new Date(Date.now() + backoffMs(message.attempts)) },
      "retried",
    );
  }
  return finish({ status: "failed", error: result.error, nextAttemptAt: null }, "failed");
}

export async function processQueue(options: { limit?: number; deadlineMs?: number } = {}): Promise<QueueReport> {
  const limit = options.limit ?? 50;
  const deadline = Date.now() + (options.deadlineMs ?? 20_000);
  const gap = 1000 / ratePerSecond();
  const report: QueueReport = { claimed: 0, sent: 0, retried: 0, failed: 0, suppressed: 0, more: false };

  // A worker that died mid-send leaves rows in "sending". The idempotency key makes a retry safe.
  await db.emailMessage.updateMany({
    where: { status: "sending", updatedAt: { lt: new Date(Date.now() - STALE_SENDING_MS) } },
    data: { status: "queued", nextAttemptAt: new Date() },
  });

  const due = await db.emailMessage.findMany({
    where: { direction: "out", status: "queued", nextAttemptAt: { lte: new Date() } },
    orderBy: { nextAttemptAt: "asc" },
    take: limit,
    select: { id: true },
  });

  let lastSendAt = 0;
  for (const row of due) {
    if (Date.now() > deadline) {
      report.more = true;
      break;
    }
    const claim = await db.emailMessage.updateMany({
      where: { id: row.id, status: "queued" },
      data: { status: "sending", attempts: { increment: 1 } },
    });
    if (claim.count !== 1) continue;
    report.claimed += 1;

    const wait = lastSendAt + gap - Date.now();
    if (wait > 0) await sleep(wait);
    lastSendAt = Date.now();

    try {
      report[await sendClaimed(row.id)] += 1;
    } catch (err) {
      await db.emailMessage.updateMany({
        where: { id: row.id, status: "sending" },
        data: { status: "queued", error: err instanceof Error ? err.message : "unknown", nextAttemptAt: new Date(Date.now() + backoffMs(1)) },
      });
      report.retried += 1;
    }
  }

  if (!report.more) {
    report.more = due.length >= limit;
  }
  return report;
}
