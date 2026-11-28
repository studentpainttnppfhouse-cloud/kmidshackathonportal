import "server-only";
import type { Tier } from "@prisma/client";
import { db } from "@/lib/db";
import { grantsForTier } from "@/lib/page-access";
import { pageLevel } from "@/lib/policy";
import { messageText, snippetOf } from "@/lib/email/sanitize";
import {
  FAILED_STATUSES,
  PAGE_SIZE,
  isUnread,
  messageWhere,
  threadWhere,
  type ChangeSet,
  type InboxParams,
} from "@/lib/email/view";

/** Data loading for the Email workspace. Callers have already checked `canEmail`. */

export type UserLite = { id: string; name: string; nickname: string | null; avatarUrl: string | null };

export async function userMap(ids: (string | null | undefined)[]): Promise<Map<string, UserLite>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (unique.length === 0) return new Map();
  const users = await db.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true, nickname: true, avatarUrl: true },
  });
  return new Map(users.map((u) => [u.id, u]));
}

export function shortName(u: UserLite | undefined | null): string {
  if (!u) return "Someone";
  return u.nickname || u.name.split(/\s+/)[0] || u.name;
}

// ---------------------------------------------------------------------------
// Unread
// ---------------------------------------------------------------------------

/** Open conversations whose last message is from outside and not yet opened by this person. */
export async function countUnreadThreads(userId: string): Promise<number> {
  const rows = await db.$queryRaw<{ n: bigint | number }[]>`
    SELECT COUNT(*) AS n
    FROM email_threads t
    LEFT JOIN email_thread_reads r ON r.threadId = t.id AND r.userId = ${userId}
    WHERE t.kind = 'conversation' AND t.status = 'open' AND t.lastDirection = 'in'
      AND (r.readAt IS NULL OR r.readAt < t.lastMessageAt)`;
  return Number(rows[0]?.n ?? 0);
}

// ---------------------------------------------------------------------------
// Workspace lists
// ---------------------------------------------------------------------------

export type InboxRow = {
  id: string;
  mailbox: string;
  status: string;
  subject: string;
  snippet: string;
  participantEmail: string;
  participantName: string | null;
  teamCode: string | null;
  lastMessageAt: Date;
  lastDirection: string;
  unread: boolean;
  hasAttachment: boolean;
  assignee: UserLite | null;
  repliedBy: UserLite | null;
};

export async function loadInbox(viewerId: string, p: InboxParams): Promise<{ rows: InboxRow[]; total: number }> {
  const where = threadWhere(p, viewerId);
  const [total, threads] = await Promise.all([
    db.emailThread.count({ where }),
    db.emailThread.findMany({
      where,
      orderBy: { lastMessageAt: "desc" },
      skip: (p.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, bodyText: true, bodyHtml: true, bodyMarkdown: true },
        },
      },
    }),
  ]);
  const ids = threads.map((t) => t.id);
  const lastIds = threads.flatMap((t) => t.messages.map((m) => m.id));
  const [reads, attachments, teams, users] = await Promise.all([
    ids.length ? db.emailThreadRead.findMany({ where: { userId: viewerId, threadId: { in: ids } } }) : [],
    lastIds.length
      ? db.attachment.findMany({ where: { parentType: "email_message", parentId: { in: lastIds }, deletedAt: null }, select: { parentId: true } })
      : [],
    db.competitionTeam.findMany({
      where: { id: { in: threads.map((t) => t.teamId).filter((x): x is string => !!x) } },
      select: { id: true, teamCode: true },
    }),
    userMap(threads.flatMap((t) => [t.assigneeId, t.lastStaffReplyById])),
  ]);
  const readAt = new Map(reads.map((r) => [r.threadId, r.readAt]));
  const withFile = new Set(attachments.map((a) => a.parentId));
  const teamCode = new Map(teams.map((t) => [t.id, t.teamCode]));

  const rows = threads.map((t): InboxRow => {
    const last = t.messages[0];
    return {
      id: t.id,
      mailbox: t.mailbox,
      status: t.status,
      subject: t.subject,
      snippet: last ? snippetOf(messageText(last)) : "",
      participantEmail: t.participantEmail,
      participantName: t.participantName,
      teamCode: t.teamId ? (teamCode.get(t.teamId) ?? null) : null,
      lastMessageAt: t.lastMessageAt,
      lastDirection: t.lastDirection,
      unread: isUnread(t, readAt.get(t.id)),
      hasAttachment: last ? withFile.has(last.id) : false,
      assignee: t.assigneeId ? (users.get(t.assigneeId) ?? null) : null,
      repliedBy: t.lastStaffReplyById && t.lastStaffReplyById !== viewerId ? (users.get(t.lastStaffReplyById) ?? null) : null,
    };
  });
  return { rows, total };
}

export type MessageRow = {
  id: string;
  threadId: string | null;
  status: string;
  subject: string;
  to: string[];
  snippet: string;
  at: Date;
  error: string | null;
  sentBy: UserLite | null;
  automated: boolean;
};

export function addressList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

export async function loadMessageList(viewerId: string, p: InboxParams): Promise<{ rows: MessageRow[]; total: number }> {
  const where = messageWhere(p, viewerId);
  const [total, messages] = await Promise.all([
    db.emailMessage.count({ where }),
    db.emailMessage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (p.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, threadId: true, status: true, subject: true, toAddresses: true, bodyText: true,
        bodyMarkdown: true, bodyHtml: true, createdAt: true, sentAt: true, error: true, sentById: true,
      },
    }),
  ]);
  const users = await userMap(messages.map((m) => m.sentById));
  return {
    total,
    rows: messages.map((m) => ({
      id: m.id,
      threadId: m.threadId,
      status: m.status,
      subject: m.subject,
      to: addressList(m.toAddresses),
      snippet: snippetOf(messageText(m), 120),
      at: m.sentAt ?? m.createdAt,
      error: m.error,
      sentBy: m.sentById ? (users.get(m.sentById) ?? null) : null,
      automated: !m.sentById,
    })),
  };
}

export async function tabCounts(viewerId: string): Promise<{ unread: number; drafts: number; failed: number }> {
  const [unread, drafts, failed] = await Promise.all([
    countUnreadThreads(viewerId),
    db.emailMessage.count({ where: { direction: "out", status: "draft", sentById: viewerId } }),
    db.emailMessage.count({ where: { direction: "out", status: { in: [...FAILED_STATUSES] } } }),
  ]);
  return { unread, drafts, failed };
}

// ---------------------------------------------------------------------------
// One conversation
// ---------------------------------------------------------------------------

export type ThreadMessage = {
  id: string;
  direction: "in" | "out";
  status: string;
  from: string;
  fromName: string | null;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  at: Date;
  error: string | null;
  sentBy: UserLite | null;
  attachments: { id: string; name: string; size: number; mimeType: string }[];
};

export type ThreadNote = { id: string; body: string; at: Date; author: UserLite | null };

export async function loadThread(viewerId: string, id: string) {
  const thread = await db.emailThread.findUnique({
    where: { id },
    include: {
      messages: { where: { status: { not: "draft" } }, orderBy: { createdAt: "asc" } },
      notes: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!thread) return null;
  const messageIds = thread.messages.map((m) => m.id);
  const [attachments, users, team, draft] = await Promise.all([
    messageIds.length
      ? db.attachment.findMany({
          where: { parentType: "email_message", parentId: { in: messageIds }, deletedAt: null },
          select: { id: true, name: true, size: true, mimeType: true, parentId: true },
          orderBy: { createdAt: "asc" },
        })
      : [],
    userMap([thread.assigneeId, thread.lastStaffReplyById, ...thread.messages.map((m) => m.sentById), ...thread.notes.map((n) => n.authorId)]),
    thread.teamId
      ? db.competitionTeam.findUnique({
          where: { id: thread.teamId },
          select: { id: true, teamCode: true, teamName: true, track: true, workflow: { select: { formId: true } } },
        })
      : null,
    db.emailMessage.findFirst({
      where: { threadId: id, direction: "out", status: "draft", sentById: viewerId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, bodyMarkdown: true },
    }),
  ]);
  const byMessage = new Map<string, ThreadMessage["attachments"]>();
  for (const a of attachments) {
    const list = byMessage.get(a.parentId) ?? [];
    list.push({ id: a.id, name: a.name, size: a.size, mimeType: a.mimeType });
    byMessage.set(a.parentId, list);
  }
  const messages: ThreadMessage[] = thread.messages.map((m) => ({
    id: m.id,
    direction: m.direction === "in" ? "in" : "out",
    status: m.status,
    from: m.fromAddress,
    fromName: m.fromName,
    to: addressList(m.toAddresses),
    cc: addressList(m.ccAddresses),
    subject: m.subject,
    text: m.direction === "out" && m.bodyMarkdown?.trim() ? m.bodyMarkdown.trim() : messageText(m),
    at: m.sentAt ?? m.createdAt,
    error: m.error,
    sentBy: m.sentById ? (users.get(m.sentById) ?? null) : null,
    attachments: byMessage.get(m.id) ?? [],
  }));
  const notes: ThreadNote[] = thread.notes.map((n) => ({ id: n.id, body: n.body, at: n.createdAt, author: users.get(n.authorId) ?? null }));
  return {
    thread: {
      id: thread.id,
      mailbox: thread.mailbox,
      kind: thread.kind,
      status: thread.status,
      subject: thread.subject,
      participantEmail: thread.participantEmail,
      participantName: thread.participantName,
      assigneeId: thread.assigneeId,
      assignee: thread.assigneeId ? (users.get(thread.assigneeId) ?? null) : null,
      lastDirection: thread.lastDirection,
      lastMessageAt: thread.lastMessageAt,
      lastStaffReplyAt: thread.lastStaffReplyAt,
      lastStaffReplyById: thread.lastStaffReplyById,
      lastStaffReplyBy: thread.lastStaffReplyById ? (users.get(thread.lastStaffReplyById) ?? null) : null,
    },
    messages,
    notes,
    team,
    draft,
  };
}

/** Staff who can open the Email workspace and so can be given a conversation. */
export async function assignableStaff(): Promise<UserLite[]> {
  const users = await db.user.findMany({
    where: { isActive: true, deletedAt: null, isAlumni: false, tier: { in: ["T2_HEAD", "T3_ADMIN", "T4_OWNER"] } },
    select: { id: true, name: true, nickname: true, avatarUrl: true, tier: true },
    orderBy: { name: "asc" },
  });
  const levels = new Map<Tier, boolean>();
  for (const tier of new Set(users.map((u) => u.tier))) {
    const pageGrants = await grantsForTier(tier);
    levels.set(tier, pageLevel({ tier, pageGrants }, "email") === "EDIT");
  }
  return users.filter((u) => levels.get(u.tier)).map(({ tier: _tier, ...rest }) => rest);
}

// ---------------------------------------------------------------------------
// Compose, bulk, templates, settings
// ---------------------------------------------------------------------------

export async function loadTeamOptions(): Promise<{ id: string; code: string; name: string; track: string }[]> {
  const teams = await db.competitionTeam.findMany({
    select: { id: true, teamCode: true, teamName: true, track: true },
    orderBy: [{ year: "desc" }, { track: "asc" }, { seq: "asc" }],
    take: 1000,
  });
  return teams.map((t) => ({ id: t.id, code: t.teamCode, name: t.teamName, track: t.track }));
}

export async function loadWorkflowOptions(): Promise<{ id: string; label: string }[]> {
  const rows = await db.competitionWorkflow.findMany({
    select: { id: true, formId: true, year: true, track: true },
    orderBy: [{ year: "desc" }, { track: "asc" }],
  });
  const forms = await db.form.findMany({ where: { id: { in: rows.map((w) => w.formId) } }, select: { id: true, title: true } });
  const title = new Map(forms.map((f) => [f.id, f.title]));
  return rows.map((w) => ({ id: w.id, label: `${w.year} ${w.track}: ${title.get(w.formId) ?? "Form"}` }));
}

export async function loadTemplates() {
  const rows = await db.emailTemplate.findMany({ orderBy: { name: "asc" }, take: 200 });
  const users = await userMap(rows.map((r) => r.createdById));
  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    subject: t.subject,
    body: t.bodyMarkdown,
    createdById: t.createdById,
    author: users.get(t.createdById) ?? null,
    updatedAt: t.updatedAt,
  }));
}

export async function loadCampaigns() {
  const rows = await db.emailCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  const users = await userMap(rows.map((r) => r.createdById));
  return rows.map((c) => ({ ...c, author: users.get(c.createdById) ?? null }));
}

export async function loadSettingsStatus() {
  const [lastResend, lastInbound, queued, sending, failed, suppressed] = await Promise.all([
    db.emailEvent.findFirst({ where: { source: "resend" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true, type: true } }),
    db.emailEvent.findFirst({ where: { source: "inbound" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true } }),
    db.emailMessage.count({ where: { direction: "out", status: "queued" } }),
    db.emailMessage.count({ where: { direction: "out", status: "sending" } }),
    db.emailMessage.count({ where: { direction: "out", status: { in: [...FAILED_STATUSES] } } }),
    db.emailSuppression.count(),
  ]);
  return {
    lastResendAt: lastResend?.receivedAt ?? null,
    lastResendType: lastResend?.type ?? null,
    lastInboundAt: lastInbound?.receivedAt ?? null,
    queued,
    sending,
    failed,
    suppressed,
    env: {
      resendKey: !!process.env.RESEND_API_KEY,
      webhookSecret: !!process.env.RESEND_WEBHOOK_SECRET,
      inboundSecret: !!process.env.INBOUND_EMAIL_SECRET,
      dispatchSecret: !!process.env.EMAIL_DISPATCH_SECRET,
    },
    senders: {
      automated: process.env.MAIL_FROM || "KMIDS Hack Portal <no-reply@kmidshackportal.com>",
      support: process.env.MAIL_SUPPORT_FROM || "KMIDS Hack Portal Support <support@kmidshackportal.com>",
    },
  };
}

// ---------------------------------------------------------------------------
// Live changes
// ---------------------------------------------------------------------------

/** Everything that changed since `since`, for the polling and streaming routes. Metadata only. */
export async function loadChanges(since: Date, withSync = true): Promise<ChangeSet> {
  const now = new Date();
  const [threads, messages, resend, inbound] = await Promise.all([
    db.emailThread.findMany({
      where: { updatedAt: { gt: since } },
      orderBy: { updatedAt: "asc" },
      take: 200,
      select: { id: true, lastMessageAt: true, lastDirection: true, status: true, assigneeId: true, lastStaffReplyById: true },
    }),
    db.emailMessage.findMany({
      where: { updatedAt: { gt: since }, status: { not: "draft" } },
      orderBy: { updatedAt: "asc" },
      take: 200,
      select: { id: true, threadId: true, status: true, updatedAt: true },
    }),
    withSync ? db.emailEvent.findFirst({ where: { source: "resend" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true } }) : null,
    withSync ? db.emailEvent.findFirst({ where: { source: "inbound" }, orderBy: { receivedAt: "desc" }, select: { receivedAt: true } }) : null,
  ]);
  return {
    now: now.toISOString(),
    threads: threads.map((t) => ({ ...t, lastMessageAt: t.lastMessageAt.toISOString() })),
    messages: messages.map((m) => ({ ...m, updatedAt: m.updatedAt.toISOString() })),
    sync: { lastResendEventAt: resend?.receivedAt.toISOString() ?? null, lastInboundEventAt: inbound?.receivedAt.toISOString() ?? null },
  };
}
