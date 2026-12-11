/**
 * Pure helpers for "Continue with Google" for applicants. No cookies, no
 * network, no database, so every check can be tested directly.
 */

export const GOOGLE_STATE_COOKIE = "kh_applicant_google";
export const GOOGLE_STATE_SECONDS = 10 * 60;
export const GOOGLE_CALLBACK_PATH = "/applicant/google/callback";
export const GOOGLE_DEFAULT_NEXT = "/applications";

export function googleConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());
}

/** Only same-site relative paths survive; anything else becomes the default. */
export function safeNext(value: unknown): string {
  if (typeof value !== "string") return GOOGLE_DEFAULT_NEXT;
  const v = value.trim();
  if (v.length === 0 || v.length > 300) return GOOGLE_DEFAULT_NEXT;
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return GOOGLE_DEFAULT_NEXT;
  if (/[\u0000-\u001f\u007f]/.test(v)) return GOOGLE_DEFAULT_NEXT;
  // Stay inside the applicant area.
  if (!/^\/(applications|applicant)(?:[/?#]|$)/.test(v)) return GOOGLE_DEFAULT_NEXT;
  return v;
}

export type GoogleFlowState = { state: string; nonce: string; verifier: string; next: string };

export function encodeFlowState(flow: GoogleFlowState): string {
  return Buffer.from(JSON.stringify(flow), "utf8").toString("base64url");
}

export function decodeFlowState(raw: string | undefined): GoogleFlowState | null {
  if (!raw || raw.length > 2000) return null;
  try {
    const o = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    const { state, nonce, verifier, next } = o;
    if (typeof state !== "string" || typeof nonce !== "string" || typeof verifier !== "string") return null;
    if (state.length < 16 || nonce.length < 16 || verifier.length < 32) return null;
    return { state, nonce, verifier, next: safeNext(next) };
  } catch {
    return null;
  }
}

/** Constant-time-ish comparison of the returned state to the cookie's. */
export function stateMatches(expected: string, returned: string | null | undefined): boolean {
  if (!returned || returned.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ returned.charCodeAt(i);
  return diff === 0;
}

export type GoogleClaims = {
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  email?: unknown;
  email_verified?: unknown;
  nonce?: unknown;
  name?: unknown;
};

/** Returns the verified identity, or null if any claim is wrong. */
export function checkIdTokenClaims(
  claims: GoogleClaims,
  opts: { clientId: string; nonce: string; now?: number },
): { email: string; name: string } | null {
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") return null;
  const aud = claims.aud;
  if (!(aud === opts.clientId || (Array.isArray(aud) && aud.includes(opts.clientId)))) return null;
  if (typeof claims.exp !== "number" || claims.exp <= now) return null;
  if (claims.nonce !== opts.nonce) return null;
  if (claims.email_verified !== true && claims.email_verified !== "true") return null;
  if (typeof claims.email !== "string") return null;
  const email = claims.email.trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^@\s]+@[^@\s]+$/.test(email)) return null;
  const name = (typeof claims.name === "string" ? claims.name.trim() : "").slice(0, 100) || email.split("@")[0].slice(0, 100);
  return { email, name };
}

export function decodeJwtPayload(jwt: string): GoogleClaims | null {
  const parts = jwt.split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as GoogleClaims;
  } catch {
    return null;
  }
}

export const GOOGLE_ERRORS: Record<string, string> = {
  denied: "Google sign-in was cancelled. You can try again or use your email and password.",
  failed: "We could not sign you in with Google. Please try again or use your email and password.",
  unavailable: "Google sign-in is not available right now.",
};

export function googleErrorMessage(code: string | undefined): string | null {
  return code && Object.hasOwn(GOOGLE_ERRORS, code) ? GOOGLE_ERRORS[code] : null;
}
