import { atLeast } from "@/lib/policy";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/session";
import { rateLimit, retryMessage } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { getGeminiConfig } from "@/lib/ai/config";
import { runTurn, type Content } from "@/lib/ai/gemini";

export const dynamic = "force-dynamic";

const MAX_CONTENTS = 80;

function validContents(value: unknown): value is Content[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_CONTENTS &&
    value.every(
      (c) =>
        c && (c.role === "user" || c.role === "model") && Array.isArray(c.parts) && c.parts.length <= 20,
    )
  );
}

export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!atLeast(viewer, "T2_HEAD")) {
    return NextResponse.json({ error: "The assistant is for department heads, admins and the owner." }, { status: 403 });
  }

  // This route acts as the signed-in person (it can create announcements and
  // edit tasks), so a request from another site is refused, like a Server
  // Action would be.
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let sameOrigin = false;
  try {
    sameOrigin = !!origin && !!host && new URL(origin).host === host;
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin) {
    return NextResponse.json({ error: "That request was not understood." }, { status: 403 });
  }

  // Each turn spends the Gemini key; 30 a minute is plenty for a person.
  const limit = rateLimit(`ai:${viewer.id}`, { limit: 30, windowMs: 60_000, blockMs: 60_000 });
  if (!limit.ok) return NextResponse.json({ error: retryMessage(limit.retryAfter) }, { status: 429 });

  const config = await getGeminiConfig();
  if (!config.apiKey) {
    return NextResponse.json(
      { error: "The assistant is not set up yet. An admin can add a Gemini API key in Settings." },
      { status: 503 },
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || !validContents(body.contents) || JSON.stringify(body.contents).length > 400_000) {
    return NextResponse.json({ error: "That request was not understood." }, { status: 400 });
  }

  try {
    const result = await runTurn({
      apiKey: config.apiKey,
      model: config.model,
      viewer,
      contents: body.contents,
      confirm: body.confirm ? { approved: Boolean(body.confirm.approved) } : undefined,
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The assistant failed.";
    await audit(viewer.id, "ai.request_failed", { type: "ai", detail: `AI assistant request failed: ${message}`.slice(0, 500) });
    return NextResponse.json({ error: message, contents: body.contents }, { status: 502 });
  }
}
