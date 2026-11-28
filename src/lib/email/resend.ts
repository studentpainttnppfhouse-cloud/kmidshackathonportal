import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** Resend over plain HTTPS: sending, and webhook signature checks. */

export type SendInput = {
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  attachments?: { filename: string; content: string }[];
  tags?: { name: string; value: string }[];
  idempotencyKey: string;
};

export type SendResult =
  | { ok: true; id: string }
  | { ok: false; retryable: boolean; status?: number; error: string };

export function resendBase(): string {
  return (process.env.RESEND_API_BASE?.trim() || "https://api.resend.com").replace(/\/+$/, "");
}

function payloadFor(input: Omit<SendInput, "idempotencyKey">) {
  return {
    from: input.from,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
    ...(input.replyTo ? { reply_to: input.replyTo } : {}),
    ...(input.headers && Object.keys(input.headers).length ? { headers: input.headers } : {}),
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    ...(input.tags?.length ? { tags: input.tags } : {}),
  };
}

export async function sendOne(input: SendInput): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, retryable: false, error: "RESEND_API_KEY is not set." };
  try {
    const res = await fetch(`${resendBase()}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify(payloadFor(input)),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (res.ok && body?.id) return { ok: true, id: body.id };
    const retryable = res.status === 429 || res.status >= 500;
    return {
      ok: false,
      retryable,
      status: res.status,
      error: `Resend answered ${res.status}${body?.message ? `: ${String(body.message).slice(0, 300)}` : ""}`,
    };
  } catch (err) {
    return { ok: false, retryable: true, error: `Could not reach Resend: ${err instanceof Error ? err.message : "unknown"}` };
  }
}

/** POST /emails/batch, up to 100 messages. The outbox does not use it: it paces single sends. */
export async function sendBatch(
  inputs: Omit<SendInput, "idempotencyKey">[],
  idempotencyKey: string,
): Promise<{ ok: true; ids: string[] } | { ok: false; retryable: boolean; status?: number; error: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, retryable: false, error: "RESEND_API_KEY is not set." };
  if (inputs.length === 0 || inputs.length > 100) return { ok: false, retryable: false, error: "A batch holds 1 to 100 emails." };
  try {
    const res = await fetch(`${resendBase()}/emails/batch`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(inputs.map(payloadFor)),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => null)) as { data?: { id: string }[] } | null;
    if (res.ok && Array.isArray(body?.data)) return { ok: true, ids: body.data.map((d) => d.id) };
    return { ok: false, retryable: res.status === 429 || res.status >= 500, status: res.status, error: `Resend answered ${res.status}` };
  } catch (err) {
    return { ok: false, retryable: true, error: `Could not reach Resend: ${err instanceof Error ? err.message : "unknown"}` };
  }
}

// ---------------------------------------------------------------------------
// Webhook signatures (Svix)
// ---------------------------------------------------------------------------

export const SVIX_TOLERANCE_SECONDS = 5 * 60;

export type SvixHeaders = { id: string | null; timestamp: string | null; signature: string | null };

/**
 * Checks `svix-id`, `svix-timestamp`, `svix-signature` against the raw body.
 * `secret` is "whsec_<base64>". `nowSeconds` is injectable for tests.
 */
export function verifySvix(
  rawBody: string,
  headers: SvixHeaders,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || !secret) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > SVIX_TOLERANCE_SECONDS) return false;

  const keyBytes = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
  if (keyBytes.length === 0) return false;
  const expected = createHmac("sha256", keyBytes).update(`${id}.${timestamp}.${rawBody}`).digest();

  for (const part of signature.split(" ")) {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) continue;
    const given = Buffer.from(value, "base64");
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Status ordering
// ---------------------------------------------------------------------------

const RANK: Record<string, number> = {
  draft: 0,
  queued: 1,
  sending: 2,
  sent: 3,
  delayed: 4,
  delivered: 5,
  failed: 6,
  bounced: 6,
  complained: 7,
};

/** A webhook may only move a message forward, never back (events arrive out of order). */
export function canAdvance(current: string, next: string): boolean {
  if (!(next in RANK) || !(current in RANK)) return false;
  return RANK[next] > RANK[current];
}

export const WEBHOOK_STATUS: Record<string, string> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};
