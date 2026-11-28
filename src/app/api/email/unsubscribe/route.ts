import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/request";
import { rateLimit, RULES } from "@/lib/rate-limit";
import { verifyUnsubscribeToken } from "@/lib/email/tokens";
import { isUniqueViolation } from "@/lib/email/outbox";
import { escapeHtml } from "@/lib/markdown";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function page(title: string, body: string, status = 200): NextResponse {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:#f6f6f8;font-family:Arial,Helvetica,sans-serif;color:#111"><main style="max-width:440px;margin:15vh auto;padding:0 16px">
<div style="background:#fff;border-radius:12px;border-top:4px solid #e0457b;padding:28px"><h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(title)}</h1>${body}</div></main></body></html>`;
  return new NextResponse(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

const INVALID = () => page("This link is not valid", "<p>The link is broken or has expired. If you still get emails you do not want, reply to one and tell us.</p>", 400);

async function limited(): Promise<boolean> {
  return !rateLimit(`unsub:${await clientIp()}`, RULES.code).ok;
}

/** Shows a confirmation page. Nothing changes until the button is pressed. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (await limited()) return page("Please wait", "<p>Too many tries. Wait a few minutes and try again.</p>", 429);
  const token = request.nextUrl.searchParams.get("t") ?? "";
  if (!verifyUnsubscribeToken(token)) return INVALID();
  return page(
    "Stop group emails?",
    `<p style="line-height:1.5">You will stop getting group emails from the KMIDS Hackathon team. We can still reply when you write to us.</p>
<form method="post" action="/api/email/unsubscribe?t=${encodeURIComponent(token)}"><button type="submit" style="background:#e0457b;color:#fff;border:0;border-radius:8px;padding:12px 20px;font-size:16px;font-weight:bold;cursor:pointer">Unsubscribe</button></form>`,
  );
}

/** Performs it. Also answers RFC 8058 one-click requests from mail apps. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (await limited()) return page("Please wait", "<p>Too many tries. Wait a few minutes and try again.</p>", 429);
  const token = request.nextUrl.searchParams.get("t") ?? "";
  const email = verifyUnsubscribeToken(token);
  if (!email) return INVALID();

  try {
    await db.emailSuppression.create({ data: { email, reason: "unsubscribe", detail: "Unsubscribed from group emails" } });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
  return page("You are unsubscribed", "<p style=\"line-height:1.5\">You will not get group emails from us any more. This does not affect replies to messages you send us.</p>");
}
