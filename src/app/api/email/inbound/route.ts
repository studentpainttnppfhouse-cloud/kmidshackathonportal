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

  // Cheap checks before reading anything: a request with no well-formed,
  // current signature header is refused without its body ever being read.
  const signature = request.headers.get("x-kmids-signature") ?? "";
  const stamp = /(?:^|,)\s*t=(\d{1,12})\s*(?:,|$)/.exec(signature);
  if (!stamp || !/(?:^|,)\s*v1=[0-9a-f]{64}\s*(?:,|$)/i.test(signature)) {
    return NextResponse.json({ ok: false, error: "Bad signature." }, { status: 401 });
  }
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(stamp[1])) > 300) {
    return NextResponse.json({ ok: false, error: "Bad signature." }, { status: 401 });
  }

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "Too large." }, { status: 413 });
  }
  // Read with a running byte count, so a body sent without Content-Length
  // (chunked) is cut off at the limit instead of filling memory.
  const raw = await readLimited(request, MAX_BODY_BYTES);
  if (raw === null) {
    return NextResponse.json({ ok: false, error: "Too large." }, { status: 413 });
  }

  const ok = verifyInbound(
    secret,
    signature,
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

async function readLimited(request: Request, max: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
