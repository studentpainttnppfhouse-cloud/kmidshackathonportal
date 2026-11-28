/** Pure helpers for matching an inbound message to a conversation. */
import { createHash } from "node:crypto";

export const MAIL_DOMAIN = "kmidshackportal.com";

const TOKEN_RE = /^(?:support|help)\+([A-Za-z0-9_-]{16,64})@kmidshackportal\.com$/i;

/** Bare address from `Name <a@b>` or `a@b`, original case. */
function rawAddress(value: string): string {
  const m = /<([^>]+)>/.exec(value);
  return (m ? m[1] : value).trim();
}

/** Bare address, lowercased. */
export function bareAddress(value: string): string {
  return rawAddress(value).toLowerCase();
}

export function extractReplyToken(addresses: string[]): string | null {
  for (const raw of addresses) {
    // Tokens are case-sensitive; only the local-part prefix and domain are not.
    const m = TOKEN_RE.exec(rawAddress(raw));
    if (m) return m[1];
  }
  return null;
}

export function mailboxFor(addresses: string[]): "help" | "support" {
  for (const raw of addresses) {
    const a = bareAddress(raw);
    if (/^help(\+[^@]*)?@kmidshackportal\.com$/.test(a)) return "help";
  }
  return "support";
}

/** Normalised `<id>` list, in order, without duplicates. */
export function messageIdsFromHeaders(inReplyTo?: string | null, references?: string | null): string[] {
  const out: string[] = [];
  for (const source of [inReplyTo ?? "", references ?? ""]) {
    for (const m of source.matchAll(/<([^<>\s]+)>/g)) {
      const id = `<${m[1]}>`;
      if (!out.includes(id)) out.push(id);
    }
  }
  return out;
}

export function normaliseSubject(subject: string): string {
  let s = (subject ?? "").trim();
  for (let i = 0; i < 20; i += 1) {
    const next = s.replace(/^\s*(?:(?:re|fwd?|aw|sv)\s*:|\[[^\]]{1,40}\])\s*/i, "");
    if (next === s) break;
    s = next;
  }
  s = s.replace(/\s+/g, " ").trim();
  return s.length > 0 ? s : "(no subject)";
}

export type InboundKeyInput = {
  messageId?: string | null;
  from?: { address?: string | null } | null;
  date?: string | null;
  subject?: string | null;
  text?: string | null;
};

/** Stable dedupe key: the Message-ID, else a hash of sender, date, subject and body start. */
export function inboundKey(p: InboundKeyInput): string {
  const id = (p.messageId ?? "").trim();
  if (id) return createHash("sha256").update(`mid:${id.toLowerCase()}`).digest("hex").slice(0, 40);
  const basis = [
    (p.from?.address ?? "").toLowerCase(),
    p.date ?? "",
    p.subject ?? "",
    (p.text ?? "").slice(0, 500),
  ].join("|");
  return createHash("sha256").update(`h:${basis}`).digest("hex").slice(0, 40);
}
