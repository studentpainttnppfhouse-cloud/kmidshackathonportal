import type { Prisma } from "@prisma/client";

/**
 * Pure helpers for the Email workspace: reading the URL, building queries,
 * unread state, status labels. No database, so they can be tested.
 */

export const PAGE_SIZE = 50;

export type Tab = "inbox" | "sent" | "drafts" | "failed";
export type Mailbox = "all" | "support" | "help";
export type StatusFilter = "open" | "resolved" | "all";
export type Assign = "all" | "me" | "none";

export type InboxParams = {
  tab: Tab;
  mailbox: Mailbox;
  status: StatusFilter;
  assign: Assign;
  q: string;
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

function pick<T extends string>(v: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

export function parseInboxParams(sp: Raw): InboxParams {
  const page = Number.parseInt(one(sp.page), 10);
  return {
    tab: pick(one(sp.tab), ["inbox", "sent", "drafts", "failed"] as const, "inbox"),
    mailbox: pick(one(sp.mailbox), ["all", "support", "help"] as const, "all"),
    status: pick(one(sp.status), ["open", "resolved", "all"] as const, "open"),
    assign: pick(one(sp.assign), ["all", "me", "none"] as const, "all"),
    q: one(sp.q).trim().slice(0, 100),
    page: Number.isFinite(page) && page > 0 && page < 10_000 ? page : 1,
  };
}

/** A link to /email with some parameters changed. Defaults are left out of the URL. */
export function inboxHref(current: InboxParams, patch: Partial<InboxParams>): string {
  const next = { ...current, ...patch };
  if (!("page" in patch)) next.page = 1;
  const qs = new URLSearchParams();
  if (next.tab !== "inbox") qs.set("tab", next.tab);
  if (next.mailbox !== "all") qs.set("mailbox", next.mailbox);
  if (next.status !== "open") qs.set("status", next.status);
  if (next.assign !== "all") qs.set("assign", next.assign);
  if (next.q) qs.set("q", next.q);
  if (next.page > 1) qs.set("page", String(next.page));
  const s = qs.toString();
  return s ? `/email?${s}` : "/email";
}

export const FAILED_STATUSES = ["failed", "bounced", "complained", "suppressed"] as const;

export function threadWhere(p: InboxParams, viewerId: string): Prisma.EmailThreadWhereInput {
  const and: Prisma.EmailThreadWhereInput[] = [{ kind: "conversation" }];
  if (p.mailbox !== "all") and.push({ mailbox: p.mailbox });
  if (p.status !== "all") and.push({ status: p.status });
  if (p.assign === "me") and.push({ assigneeId: viewerId });
  if (p.assign === "none") and.push({ assigneeId: null });
  if (p.q) {
    and.push({
      OR: [
        { subject: { contains: p.q } },
        { participantEmail: { contains: p.q } },
        { participantName: { contains: p.q } },
        { messages: { some: { bodyText: { contains: p.q } } } },
      ],
    });
  }
  return { AND: and };
}

export function messageWhere(p: InboxParams, viewerId: string): Prisma.EmailMessageWhereInput {
  const and: Prisma.EmailMessageWhereInput[] = [{ direction: "out" }];
  if (p.tab === "drafts") and.push({ status: "draft", sentById: viewerId });
  else if (p.tab === "failed") and.push({ status: { in: [...FAILED_STATUSES] } });
  else and.push({ status: { not: "draft" } });
  if (p.q) {
    and.push({
      OR: [
        { subject: { contains: p.q } },
        // Automated mail (no sender) is searched by subject only.
        { bodyText: { contains: p.q }, sentById: { not: null } },
        { bodyMarkdown: { contains: p.q } },
        { thread: { is: { participantEmail: { contains: p.q } } } },
      ],
    });
  }
  return { AND: and };
}

/**
 * A conversation is unread for someone when the last thing in it came from
 * outside and they have not opened it since. Our own replies never count.
 */
export function isUnread(
  thread: { lastMessageAt: Date; lastDirection: string },
  readAt: Date | null | undefined,
): boolean {
  if (thread.lastDirection !== "in") return false;
  if (!readAt) return true;
  return readAt.getTime() < thread.lastMessageAt.getTime();
}

export type Tone = "ok" | "info" | "warn" | "danger" | "neutral";

export const DELIVERY_LABEL: Record<string, string> = {
  draft: "Draft",
  queued: "Queued",
  sending: "Sending",
  sent: "Sent",
  delivered: "Delivered",
  delayed: "Delayed",
  bounced: "Bounced",
  complained: "Marked as spam",
  failed: "Failed",
  suppressed: "Not sent (blocked address)",
  received: "Received",
};

export const DELIVERY_TONE: Record<string, Tone> = {
  draft: "neutral",
  queued: "neutral",
  sending: "info",
  sent: "info",
  delivered: "ok",
  delayed: "warn",
  bounced: "danger",
  complained: "danger",
  failed: "danger",
  suppressed: "warn",
  received: "neutral",
};

export const TONE_CLASS: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok-strong",
  info: "bg-info-soft text-info-strong",
  warn: "bg-warn-soft text-warn-strong",
  danger: "bg-danger-soft text-danger-strong",
  neutral: "bg-neutral-soft text-neutral-strong",
};

/** "just now", "2 minutes ago", "3 hours ago", or a date for older things. */
export function relativeTime(then: Date | string | number, now: Date | number = new Date()): string {
  const t = new Date(then).getTime();
  const diff = Math.max(0, new Date(now).getTime() - t);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"} ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.floor(hr / 24);
  if (day < 14) return `${day} day${day === 1 ? "" : "s"} ago`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" }).format(t);
}

/** True when someone other than `me` replied after the page was opened. */
export function repliedByOther(
  baselineAt: string | null,
  latest: { at: string | null; byId: string | null },
  me: string,
): boolean {
  if (!latest.at || !latest.byId || latest.byId === me) return false;
  if (!baselineAt) return true;
  return new Date(latest.at).getTime() > new Date(baselineAt).getTime();
}

/** Fills the send-time tokens with sample text, for the Preview button. */
export function previewTokens(source: string, v: { name?: string | null; team?: string | null; teamCode?: string | null }): string {
  const map: Record<string, string> = {
    name: v.name?.trim() || "there",
    team: v.team?.trim() || "your team",
    teamcode: v.teamCode?.trim() || "your team code",
  };
  return source.replace(/\{\{\s*(name|team|teamCode)\s*\}\}/gi, (_m, k: string) => map[k.toLowerCase()]);
}

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

/** Splits typed text into valid addresses (lower case, no duplicates) and bad entries. */
export function parseRecipientText(text: string): { valid: string[]; invalid: string[] } {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const part = raw.trim().replace(/^<|>$/g, "").toLowerCase();
    if (!part) continue;
    if (EMAIL_RE.test(part) && part.length <= 254) {
      if (!seen.has(part)) {
        seen.add(part);
        valid.push(part);
      }
    } else invalid.push(raw.trim());
  }
  return { valid, invalid };
}

export type ChangeSet = {
  now: string;
  threads: { id: string; lastMessageAt: string; lastDirection: string; status: string; assigneeId: string | null; lastStaffReplyById: string | null }[];
  messages: { id: string; threadId: string | null; status: string; updatedAt: string }[];
  sync: { lastResendEventAt: string | null; lastInboundEventAt: string | null };
};

export function hasChanges(c: Pick<ChangeSet, "threads" | "messages">): boolean {
  return c.threads.length > 0 || c.messages.length > 0;
}

/** Parses the `since` query value, with a short look back when it is missing or bad. */
export function parseSince(raw: string | null, now: Date = new Date()): Date {
  const t = raw ? Date.parse(raw) : NaN;
  if (!Number.isFinite(t)) return new Date(now.getTime() - 15_000);
  const floor = now.getTime() - 24 * 60 * 60 * 1000;
  return new Date(Math.min(Math.max(t, floor), now.getTime()));
}
