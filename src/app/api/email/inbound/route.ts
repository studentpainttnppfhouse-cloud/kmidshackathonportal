import { NextResponse } from "next/server";
import { verifyInbound } from "@/lib/email/inbound-signature";
import { inboundPayloadSchema, processInbound } from "@/lib/email/inbound";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 30 * 1024 * 1024;

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.INBOUND_EMAIL_SECRET ?? "";
  if (secret.length < 16) {
    return NextResponse.json({ ok: false, error: "Inbound email is not configured." }, { status: 503 });
  }

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "Too large." }, { status: 413 });
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "Too large." }, { status: 413 });
  }

  const ok = verifyInbound(
    secret,
    request.headers.get("x-kmids-signature"),
    raw,
    Math.floor(Date.now() / 1000),
  );
  if (!ok) return NextResponse.json({ ok: false, error: "Bad signature." }, { status: 401 });

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = inboundPayloadSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid message." }, { status: 400 });
  }

  try {
    const result = await processInbound(parsed.data);
    return NextResponse.json({ ok: true, threadId: result.threadId, duplicate: result.duplicate === true });
  } catch {
    // 500 makes the Worker retry; nothing about the message is echoed.
    return NextResponse.json({ ok: false, error: "Could not store the message." }, { status: 500 });
  }
}
