/**
 * HMAC signing for Worker -> portal posts.
 *
 * Header: `t=<unix seconds>,v1=<hex hmac-sha256(secret, `${t}.${body}`)>`.
 * Pure (node:crypto only) so the route and the test script share it.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_TOLERANCE_SECONDS = 300;

export function signInbound(secret: string, body: string, t: number): string {
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

export function verifyInbound(
  secret: string,
  header: string | null | undefined,
  body: string,
  nowSeconds: number,
): boolean {
  if (!header || !secret) return false;
  let t: number | null = null;
  let v1: string | null = null;
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") t = /^\d{1,12}$/.test(value) ? Number(value) : null;
    else if (key === "v1") v1 = value;
  }
  if (t === null || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  if (Math.abs(nowSeconds - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${body}`).digest();
  const given = Buffer.from(v1, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}
