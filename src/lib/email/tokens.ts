import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Small pure helpers for the email workspace: random ids and tokens, derived
 * idempotency keys, and the signed unsubscribe token. No database, no network.
 */

/** URL-safe random token for `support+<token>@`. 24 characters, 144 bits. */
export function newReplyToken(): string {
  return randomBytes(18).toString("base64url");
}

/** A cuid-shaped id we can choose before the row exists (so the Message-ID is known). */
export function newId(): string {
  return `c${randomBytes(12).toString("hex")}`;
}

/** One stable key per (client key, recipient). The same pair always gives the same key. */
export function deriveIdempotencyKey(base: string, recipient: string): string {
  return createHash("sha256").update(`${base}\n${recipient.trim().toLowerCase()}`).digest("hex");
}

/** Public origin for links that leave the portal. Works without a request. */
export function publicOrigin(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      /* fall through */
    }
  }
  // Render sets this to the service's public onrender.com address.
  const render = process.env.RENDER_EXTERNAL_URL?.trim();
  if (render) {
    try {
      return new URL(render).origin;
    } catch {
      /* fall through */
    }
  }
  return process.env.NODE_ENV === "production" ? "https://kmidshackportal.com" : "http://localhost:3000";
}

function unsubscribeSecret(): string {
  return process.env.EMAIL_UNSUBSCRIBE_SECRET?.trim() || process.env.AUTH_SECRET?.trim() || "";
}

function mac(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(`unsubscribe:${payload}`).digest("base64url");
}

/** base64url(email) + "." + HMAC. Returns null when no secret is configured. */
export function signUnsubscribeToken(email: string, secret: string = unsubscribeSecret()): string | null {
  if (!secret) return null;
  const payload = Buffer.from(email.trim().toLowerCase(), "utf8").toString("base64url");
  return `${payload}.${mac(payload, secret)}`;
}

/** The address inside a valid token, or null. Constant-time on the signature. */
export function verifyUnsubscribeToken(token: string, secret: string = unsubscribeSecret()): string | null {
  if (!secret || typeof token !== "string") return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1 || token.length > 600) return null;
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(mac(payload, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const email = Buffer.from(payload, "base64url").toString("utf8");
    return /^[^\s@]+@[^\s@]+$/.test(email) ? email : null;
  } catch {
    return null;
  }
}

export function unsubscribeUrl(email: string): string | null {
  const token = signUnsubscribeToken(email);
  return token ? `${publicOrigin()}/api/email/unsubscribe?t=${encodeURIComponent(token)}` : null;
}
