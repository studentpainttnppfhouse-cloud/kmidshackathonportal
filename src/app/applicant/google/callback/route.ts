import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { appOrigin } from "@/lib/request";
import { createApplicantSession } from "@/lib/applicant/session";
import {
  GOOGLE_CALLBACK_PATH,
  GOOGLE_STATE_COOKIE,
  checkIdTokenClaims,
  decodeFlowState,
  decodeJwtPayload,
  googleConfigured,
  stateMatches,
} from "@/lib/applicant/google-rules";

export const dynamic = "force-dynamic";

/** Google redirects here. Callback path: /applicant/google/callback */
export async function GET(request: NextRequest) {
  const origin = await appOrigin();
  const fail = (code: string) => {
    const res = NextResponse.redirect(new URL("/applicant/login?error=" + code, origin));
    res.cookies.set(GOOGLE_STATE_COOKIE, "", { path: "/applicant/google", maxAge: 0 });
    return res;
  };

  if (!googleConfigured()) return fail("unavailable");
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return fail("denied");

  const flow = decodeFlowState(request.cookies.get(GOOGLE_STATE_COOKIE)?.value);
  const code = params.get("code");
  if (!flow || !code || !stateMatches(flow.state, params.get("state"))) return fail("failed");

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  let identity: { email: string; name: string } | null;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: origin + GOOGLE_CALLBACK_PATH,
        grant_type: "authorization_code",
        code_verifier: flow.verifier,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenRes.ok) return fail("failed");
    const { id_token } = (await tokenRes.json()) as { id_token?: string };
    // The token came straight from Google's token endpoint over TLS, so its
    // claims are checked rather than its signature (OIDC Core 3.1.3.7).
    const claims = id_token ? decodeJwtPayload(id_token) : null;
    identity = claims ? checkIdTokenClaims(claims, { clientId, nonce: flow.nonce }) : null;
  } catch (error) {
    console.error("[applicant-google]", error instanceof Error ? error.message : error);
    return fail("failed");
  }
  if (!identity) return fail("failed");

  let account = await db.applicantAccount.findUnique({ where: { email: identity.email }, select: { id: true } });
  if (!account) {
    try {
      account = await db.applicantAccount.create({
        data: {
          email: identity.email,
          name: identity.name,
          // Nobody knows this password; the account can still set one via "forgot password".
          passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
        },
        select: { id: true },
      });
      await audit(null, "applicant.signed_up", { type: "applicant", id: account.id, detail: "Applicant account created with Google" });
    } catch (error) {
      if ((error as { code?: string })?.code !== "P2002") {
        console.error("[applicant-google]", error);
        return fail("failed");
      }
      account = await db.applicantAccount.findUnique({ where: { email: identity.email }, select: { id: true } });
      if (!account) return fail("failed");
    }
  }

  await createApplicantSession(account.id);
  const res = NextResponse.redirect(new URL(flow.next, origin));
  res.cookies.set(GOOGLE_STATE_COOKIE, "", { path: "/applicant/google", maxAge: 0 });
  return res;
}
