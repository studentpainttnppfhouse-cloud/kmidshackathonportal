import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { processQueue } from "@/lib/email/outbox";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Works the email queue. A scheduler calls this every minute with a bearer secret. */
async function run(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.EMAIL_DISPATCH_SECRET?.trim();
  if (!secret || secret.length < 16) {
    return NextResponse.json(
      { status: "disabled", error: "EMAIL_DISPATCH_SECRET is not set (or is under 16 characters), so the email dispatcher is switched off." },
      { status: 503 },
    );
  }

  const header = request.headers.get("authorization") ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!bearer || !safeEqual(bearer, secret)) {
    return NextResponse.json({ status: "unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const report = await processQueue({ limit: 100, deadlineMs: 25_000 });
  return NextResponse.json({ status: "ok", ...report, tookMs: Date.now() - startedAt, time: new Date().toISOString() });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return run(request);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return run(request);
}
