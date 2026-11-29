import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { requestOrigin } from "@/lib/request";

/**
 * Passkeys (WebAuthn) via @simplewebauthn/server.
 *
 * The challenge lives in a short-lived httpOnly cookie rather than a table:
 * it is single-use, five minutes long, and only ever read back by the same
 * browser that asked for it.
 */
const CHALLENGE_COOKIE = "hs_webauthn";
const CHALLENGE_TTL_S = 5 * 60;

export const RP_NAME = "Hackathon Studio";

/**
 * The relying party must match the address the browser is on, or the browser
 * refuses with "The RP ID ... is invalid for this domain". So it is taken from
 * the request itself, not from APP_URL, but only when that host is trusted.
 *
 * WEBAUTHN_RP_ID is still honoured, but only when it is the request's host or
 * a parent domain of it, which is the only case a browser accepts.
 */
export async function relyingParty(): Promise<{ rpID: string; origin: string }> {
  // Only a host on the trusted list is believed; see src/lib/request.ts.
  const origin = await requestOrigin();
  const hostname = new URL(origin).hostname;

  const configured = process.env.WEBAUTHN_RP_ID?.trim().toLowerCase();
  const rpID =
    configured && (hostname === configured || hostname.endsWith(`.${configured}`))
      ? configured
      : hostname;
  return { rpID, origin };
}

/**
 * The challenge cookie is signed, so a browser cannot choose its own
 * challenge. Without the signature an attacker who captured one passkey
 * response could set the cookie to that response's challenge and replay it.
 * The signing key comes from AUTH_SECRET; a per-process random key is used if
 * it is missing, which still works on a single server.
 */
const FALLBACK_KEY = randomBytes(32);

function challengeKey(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16 || secret.startsWith("replace-me")) return FALLBACK_KEY;
  return createHash("sha256").update(`hackathon-studio:webauthn:${secret}`).digest();
}

function sign(value: string): string {
  return createHmac("sha256", challengeKey()).update(value).digest("base64url");
}

export async function storeChallenge(purpose: "register" | "login", challenge: string) {
  const jar = await cookies();
  const expires = Date.now() + CHALLENGE_TTL_S * 1000;
  const body = `${purpose}.${challenge}.${expires}`;
  jar.set(CHALLENGE_COOKIE, `${body}.${sign(body)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/api/passkeys",
    maxAge: CHALLENGE_TTL_S,
  });
}

/** Reads and burns the challenge. Returns null if missing, forged or expired. */
export async function takeChallenge(purpose: "register" | "login"): Promise<string | null> {
  const jar = await cookies();
  const raw = jar.get(CHALLENGE_COOKIE)?.value ?? "";
  jar.set(CHALLENGE_COOKIE, "", { path: "/api/passkeys", maxAge: 0 });
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [p, challenge, expires, mac] = parts;
  const body = `${p}.${challenge}.${expires}`;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (p !== purpose || !challenge || !(Number(expires) > Date.now())) return null;
  return challenge;
}

export function labelFromUserAgent(ua: string | null): string {
  if (!ua) return "Passkey";
  const device = /iPhone|iPad/.test(ua)
    ? "iPhone/iPad"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "Mac"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "Device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "";
  return browser ? `${device} · ${browser}` : device;
}
