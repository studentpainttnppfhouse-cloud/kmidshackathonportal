import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { appOrigin } from "@/lib/request";
import {
  GOOGLE_CALLBACK_PATH,
  GOOGLE_STATE_COOKIE,
  GOOGLE_STATE_SECONDS,
  encodeFlowState,
  googleConfigured,
  safeNext,
} from "@/lib/applicant/google-rules";

export const dynamic = "force-dynamic";

/** Begins Google sign-in for applicants: OAuth code flow with PKCE and a state cookie. */
export async function GET(request: NextRequest) {
  const origin = await appOrigin();
  if (!googleConfigured()) return NextResponse.redirect(new URL("/applicant/login?error=unavailable", origin));

  const state = randomBytes(24).toString("base64url");
  const nonce = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const next = safeNext(request.nextUrl.searchParams.get("next"));

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: origin + GOOGLE_CALLBACK_PATH,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  });

  const res = NextResponse.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params);
  res.cookies.set(GOOGLE_STATE_COOKIE, encodeFlowState({ state, nonce, verifier, next }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/applicant/google",
    maxAge: GOOGLE_STATE_SECONDS,
  });
  return res;
}
