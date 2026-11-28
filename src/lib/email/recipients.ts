import "server-only";
import { db } from "@/lib/db";
import { keyQuestionIds, type Track } from "@/lib/competition/schema";

export type Recipient = {
  email: string;
  name: string | null;
  teamId: string | null;
  teamCode: string | null;
  teamName: string | null;
};

export type Audience =
  | { kind: "addresses"; emails: string[] }
  | { kind: "team"; teamId: string }
  | {
      kind: "group";
      workflowId?: string;
      track?: "internal" | "external";
      registrationStatus?: string[];
      paymentStatus?: string[];
      finalist?: boolean;
      roundOne?: "submitted" | "not_submitted";
    };

export const MAX_ADDRESSES = 200;
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

export function normaliseEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

/** Validates, lowercases and dedupes typed addresses. Invalid ones are reported, not dropped silently. */
export function parseAddresses(emails: string[]): { valid: string[]; invalid: string[] } {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const raw of emails) {
    if (!raw.trim()) continue;
    const e = normaliseEmail(raw);
    if (!e) invalid.push(raw.trim());
    else if (!seen.has(e)) {
      seen.add(e);
      valid.push(e);
    }
  }
  return { valid, invalid };
}

/** Splits a text box ("a@x.com, b@y.com" or one per line) into raw entries. */
export function splitAddressList(text: string): string[] {
  return text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
}

/** First occurrence wins (so a named team member beats a bare address). */
export function dedupeRecipients(list: Recipient[]): Recipient[] {
  const seen = new Map<string, Recipient>();
  for (const r of list) {
    const email = normaliseEmail(r.email);
    if (!email) continue;
    const existing = seen.get(email);
    if (!existing) seen.set(email, { ...r, email });
    else if (!existing.name && r.name) seen.set(email, { ...existing, name: r.name });
  }
  return [...seen.values()];
}

type TeamLike = {
  id: string;
  track: string;
  teamCode: string;
  teamName: string;
  memberCount: number;
  representativeEmail: string;
  registration: unknown;
};

/** Every member email from the registration answers, plus the representative. Pure. */
export function extractTeamRecipients(team: TeamLike): Recipient[] {
  const answers = (team.registration && typeof team.registration === "object" ? team.registration : {}) as Record<string, unknown>;
  const ids = keyQuestionIds(team.track === "external" ? "external" : "internal");
  const base = { teamId: team.id, teamCode: team.teamCode, teamName: team.teamName };
  const out: Recipient[] = [];
  const count = Math.max(1, Math.min(team.memberCount || 1, 20));
  for (let n = 1; n <= count; n += 1) {
    const email = normaliseEmail(String(answers[ids.memberEmail(n)] ?? ""));
    if (!email) continue;
    const name = String(answers[ids.memberName(n)] ?? "").trim() || null;
    out.push({ email, name, ...base });
  }
  const rep = normaliseEmail(team.representativeEmail ?? "");
  if (rep) out.push({ email: rep, name: null, ...base });
  return dedupeRecipients(out);
}

export async function teamRecipients(teamId: string): Promise<Recipient[]> {
  const team = await db.competitionTeam.findUnique({ where: { id: teamId } });
  return team ? extractTeamRecipients(team) : [];
}

export async function suppressionMap(emails: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (let i = 0; i < emails.length; i += 500) {
    const rows = await db.emailSuppression.findMany({ where: { email: { in: emails.slice(i, i + 500) } } });
    for (const r of rows) map.set(r.email, r.reason);
  }
  return map;
}

/** Pure: which recipients survive suppression. Bulk drops every reason, a conversation only bounce and complaint. */
export function filterSuppressed(
  list: Recipient[],
  suppressed: Map<string, string>,
  forBulk: boolean,
): { recipients: Recipient[]; suppressedCount: number } {
  const recipients = list.filter((r) => {
    const reason = suppressed.get(r.email);
    if (!reason) return true;
    if (forBulk) return false;
    return !(reason === "bounce" || reason === "complaint");
  });
  return { recipients, suppressedCount: list.length - recipients.length };
}

export async function resolveAudience(
  audience: Audience,
  options: { forBulk: boolean },
): Promise<{ recipients: Recipient[]; suppressedCount: number }> {
  let list: Recipient[] = [];

  if (audience.kind === "addresses") {
    const { valid } = parseAddresses(audience.emails.slice(0, MAX_ADDRESSES * 5));
    list = valid.slice(0, MAX_ADDRESSES).map((email) => ({ email, name: null, teamId: null, teamCode: null, teamName: null }));
  } else if (audience.kind === "team") {
    list = await teamRecipients(audience.teamId);
  } else {
    const teams = await db.competitionTeam.findMany({
      where: {
        ...(audience.workflowId ? { workflowId: audience.workflowId } : {}),
        ...(audience.track ? { track: audience.track as Track } : {}),
        ...(audience.registrationStatus?.length ? { registrationStatus: { in: audience.registrationStatus } } : {}),
        ...(audience.paymentStatus?.length ? { paymentStatus: { in: audience.paymentStatus } } : {}),
        ...(audience.finalist !== undefined ? { finalist: audience.finalist } : {}),
      },
      include: { submissions: { where: { stage: "F" }, select: { status: true } } },
      orderBy: { registeredAt: "asc" },
    });
    for (const t of teams) {
      const submitted = t.submissions.some((s) => s.status === "final");
      if (audience.roundOne === "submitted" && !submitted) continue;
      if (audience.roundOne === "not_submitted" && submitted) continue;
      list.push(...extractTeamRecipients(t));
    }
    list = dedupeRecipients(list);
  }

  const unique = dedupeRecipients(list);
  const suppressed = await suppressionMap(unique.map((r) => r.email));
  return filterSuppressed(unique, suppressed, options.forBulk);
}
