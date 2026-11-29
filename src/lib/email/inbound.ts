import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { CHUNK_BYTES, formatBytes, safeFileName, safeMimeType } from "@/lib/attachments";
import {
  bareAddress,
  extractReplyToken,
  inboundKey,
  mailboxFor,
  messageIdsFromHeaders,
  normaliseSubject,
} from "@/lib/email/threading";

const addressSchema = z.object({
  address: z.string().max(254).default(""),
  name: z.string().max(300).nullish(),
});

/** The JSON the Worker posts. Bounded so a bad post cannot fill the database. */
export const inboundPayloadSchema = z.object({
  id: z.string().max(400).optional(),
  envelopeFrom: z.string().max(400).nullish(),
  envelopeTo: z.string().max(400).nullish(),
  messageId: z.string().max(300).nullish(),
  inReplyTo: z.string().max(1000).nullish(),
  references: z.string().max(20000).nullish(),
  from: addressSchema,
  to: z.array(addressSchema).max(100).default([]),
  cc: z.array(addressSchema).max(100).default([]),
  replyTo: z.string().max(254).nullish(),
  subject: z.string().max(2000).default(""),
  date: z.string().max(100).nullish(),
  text: z.string().max(2_000_000).nullish(),
  html: z.string().max(5_000_000).nullish(),
  autoSubmitted: z.string().max(100).nullish(),
  attachments: z
    .array(
      z.object({
        filename: z.string().max(500).default("attachment"),
        mimeType: z.string().max(200).default("application/octet-stream"),
        contentBase64: z.string().max(14_000_000),
        size: z.number().int().min(0).max(11 * 1024 * 1024).optional(),
      }),
    )
    .max(20)
    .default([]),
  droppedAttachments: z.array(z.string().max(500)).max(50).default([]),
});

export type InboundPayload = z.infer<typeof inboundPayloadSchema>;

export type InboundResult = {
  threadId: string | null;
  messageId: string | null;
  /** True when this message started a new conversation. */
  created: boolean;
  /** True when we had already stored this message (or ignored a loop). */
  duplicate?: boolean;
};

function newReplyToken(): string {
  return randomBytes(18).toString("base64url"); // 24 url-safe characters
}

function isOwnAutomatedSender(address: string): boolean {
  return /^(no-reply|noreply|support|help)(\+[^@]*)?@kmidshackportal\.com$/.test(address);
}

function isAutoReply(p: InboundPayload): boolean {
  const v = (p.autoSubmitted ?? "").trim().toLowerCase();
  return v !== "" && v !== "no";
}

/** The team whose representative or any member email is this address. */
async function findTeamId(email: string): Promise<string | null> {
  const direct = await db.competitionTeam.findFirst({
    where: { representativeEmail: email },
    select: { id: true },
    orderBy: { registeredAt: "desc" },
  });
  if (direct) return direct.id;
  // Member emails live in the registration answers (I-C<n>-05 / E-C<n>-05).
  // Scan the newest teams; registrations are few hundred at most.
  const teams = await db.competitionTeam.findMany({
    select: { id: true, registration: true },
    orderBy: { registeredAt: "desc" },
    take: 2000,
  });
  const memberKey = /^[IE]-C\d+-05$/;
  for (const t of teams) {
    const reg = t.registration;
    if (!reg || typeof reg !== "object" || Array.isArray(reg)) continue;
    for (const [k, v] of Object.entries(reg as Record<string, unknown>)) {
      if (memberKey.test(k) && typeof v === "string" && v.trim().toLowerCase() === email) return t.id;
    }
  }
  return null;
}

async function storeAttachment(
  messageId: string,
  uploadedById: string,
  file: { filename: string; mimeType: string; contentBase64: string },
): Promise<void> {
  const bytes = Buffer.from(file.contentBase64, "base64");
  const name = safeFileName(file.filename);
  const attachment = await db.attachment.create({
    data: {
      parentType: "email_message",
      parentId: messageId,
      name,
      mimeType: safeMimeType(file.mimeType, name),
      size: bytes.byteLength,
      checksum: createHash("sha256").update(bytes).digest("hex"),
      storage: "db",
      departmentId: null,
      uploadedById,
    },
    select: { id: true },
  });
  for (let offset = 0, idx = 0; offset < bytes.byteLength; offset += CHUNK_BYTES, idx += 1) {
    await db.attachmentChunk.create({
      data: {
        attachmentId: attachment.id,
        idx,
        bytes: bytes.subarray(offset, Math.min(offset + CHUNK_BYTES, bytes.byteLength)),
      },
    });
  }
  await audit(null, "attachment.uploaded", {
    type: "email_message",
    id: messageId,
    detail: `Inbound email file ${name} (${formatBytes(bytes.byteLength)})`,
  });
}

/**
 * Store one inbound message and attach it to a conversation.
 *
 * Loop and auto-reply handling (kept simple): mail from our own no-reply,
 * support or help addresses is dropped (returned as duplicate: true), so we
 * can never answer ourselves forever. Mail with an `Auto-Submitted` header
 * other than "no" is stored, but never reopens a resolved conversation.
 */
export async function processInbound(payload: InboundPayload): Promise<InboundResult> {
  const sender = bareAddress(payload.from.address || payload.envelopeFrom || "");
  if (!sender) return { threadId: null, messageId: null, created: false, duplicate: true };
  if (isOwnAutomatedSender(sender)) {
    return { threadId: null, messageId: null, created: false, duplicate: true };
  }

  const key = inboundKey({
    messageId: payload.messageId,
    from: { address: sender },
    date: payload.date,
    subject: payload.subject,
    text: payload.text,
  });
  const eventId = `inbound:${key}`;
  // The sender writes these headers. Only a plain <id@host> shape is kept, so
  // nothing odd (line breaks, extra headers) can flow into a reply's headers.
  const rawMessageId = payload.messageId?.trim() ?? "";
  const messageIdHeader = /^<[^<>\s]{1,250}>$/.test(rawMessageId) ? rawMessageId : null;

  const existingEvent = await db.emailEvent.findUnique({ where: { id: eventId }, select: { id: true } });
  if (existingEvent) return { threadId: await threadOfKey(messageIdHeader), messageId: null, created: false, duplicate: true };
  if (messageIdHeader) {
    const existing = await db.emailMessage.findUnique({
      where: { messageIdHeader },
      select: { id: true, threadId: true },
    });
    if (existing) return { threadId: existing.threadId, messageId: existing.id, created: false, duplicate: true };
  }
  try {
    await db.emailEvent.create({
      data: {
        id: eventId,
        source: "inbound",
        type: "email.received",
        payload: { from: sender, subject: payload.subject.slice(0, 200), messageId: messageIdHeader },
      },
    });
  } catch {
    // Unique clash: a concurrent delivery of the same message won the race.
    return { threadId: await threadOfKey(messageIdHeader), messageId: null, created: false, duplicate: true };
  }

  const recipients = [
    ...payload.to.map((a) => a.address),
    ...payload.cc.map((a) => a.address),
    ...(payload.envelopeTo ? [payload.envelopeTo] : []),
  ].filter(Boolean);
  const subject = normaliseSubject(payload.subject).slice(0, 300);
  const senderName = payload.from.name?.trim().slice(0, 200) || null;

  // 1. Reply token, 2. Message-ID headers, 3. new conversation.
  let thread: { id: string; kind: string; status: string } | null = null;
  const token = extractReplyToken(recipients);
  if (token) {
    thread = await db.emailThread.findUnique({
      where: { replyToken: token },
      select: { id: true, kind: true, status: true },
    });
  }
  if (!thread) {
    const ids = messageIdsFromHeaders(payload.inReplyTo, payload.references);
    if (ids.length > 0) {
      const hit = await db.emailMessage.findFirst({
        where: { messageIdHeader: { in: ids }, threadId: { not: null } },
        orderBy: { createdAt: "desc" },
        select: { threadId: true },
      });
      if (hit?.threadId) {
        thread = await db.emailThread.findUnique({
          where: { id: hit.threadId },
          select: { id: true, kind: true, status: true },
        });
      }
    }
  }

  const now = new Date();
  let created = false;
  let threadId: string;
  if (thread) {
    threadId = thread.id;
    const data: Record<string, unknown> = { lastMessageAt: now, lastDirection: "in" };
    if (thread.kind === "broadcast") data.kind = "conversation";
    if (thread.status === "resolved" && !isAutoReply(payload)) data.status = "open";
    await db.emailThread.update({ where: { id: thread.id }, data });
  } else {
    created = true;
    const teamId = await findTeamId(sender);
    const row = await db.emailThread.create({
      data: {
        mailbox: mailboxFor(recipients),
        kind: "conversation",
        subject,
        status: "open",
        participantEmail: sender.slice(0, 254),
        participantName: senderName,
        teamId,
        replyToken: newReplyToken(),
        lastMessageAt: now,
        lastDirection: "in",
      },
      select: { id: true },
    });
    threadId = row.id;
  }

  const message = await db.emailMessage.create({
    data: {
      threadId,
      direction: "in",
      status: "received",
      fromAddress: sender.slice(0, 254),
      fromName: senderName,
      toAddresses: payload.to.map((a) => bareAddress(a.address)).filter(Boolean),
      ccAddresses: payload.cc.map((a) => bareAddress(a.address)).filter(Boolean),
      subject: subject,
      bodyText: payload.text ?? null,
      bodyHtml: payload.html ?? null,
      messageIdHeader,
      inReplyTo: messageIdsFromHeaders(payload.inReplyTo, null)[0] ?? null,
      references: messageIdsFromHeaders(null, payload.references).slice(-20).join(" ") || null,
      sentAt: payload.date && !Number.isNaN(Date.parse(payload.date)) ? new Date(payload.date) : now,
    },
    select: { id: true },
  });

  if (payload.attachments.length > 0) {
    const owner = await db.user.findFirst({
      where: { tier: "T4_OWNER" },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (owner) {
      for (const file of payload.attachments) {
        try {
          await storeAttachment(message.id, owner.id, file);
        } catch {
          // A bad attachment must not lose the message itself.
        }
      }
    }
  }

  // Unread for everyone again.
  await db.emailThreadRead.deleteMany({ where: { threadId } });

  await audit(null, "email.received", {
    type: "email_thread",
    id: threadId,
    detail: `Inbound email from ${sender}${payload.droppedAttachments.length ? ` (${payload.droppedAttachments.length} attachment(s) dropped as too large)` : ""}`,
  });

  return { threadId, messageId: message.id, created };
}

async function threadOfKey(messageIdHeader: string | null): Promise<string | null> {
  if (!messageIdHeader) return null;
  const m = await db.emailMessage.findUnique({
    where: { messageIdHeader },
    select: { threadId: true },
  });
  return m?.threadId ?? null;
}
