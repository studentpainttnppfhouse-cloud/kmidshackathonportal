import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { canAdvance, verifySvix, WEBHOOK_STATUS } from "@/lib/email/resend";
import { isUniqueViolation } from "@/lib/email/outbox";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ResendEvent = {
  type?: string;
  created_at?: string;
  data?: { email_id?: string; to?: string[] | string; bounce?: { type?: string; message?: string }; reason?: string };
};

async function suppress(email: string, reason: "bounce" | "complaint", detail: string) {
  const address = email.trim().toLowerCase();
  if (!address) return;
  const existing = await db.emailSuppression.findUnique({ where: { email: address } });
  if (!existing) {
    await db.emailSuppression.create({ data: { email: address, reason, detail } }).catch((e) => {
      if (!isUniqueViolation(e)) throw e;
    });
  } else if (existing.reason !== "complaint" && existing.reason !== reason) {
    await db.emailSuppression.update({ where: { email: address }, data: { reason, detail } });
  }
}

/** Resend delivery webhooks. Svix-signed, processed once per svix-id. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!secret) return NextResponse.json({ status: "disabled" }, { status: 503 });

  const raw = await request.text();
  const valid = verifySvix(
    raw,
    {
      id: request.headers.get("svix-id"),
      timestamp: request.headers.get("svix-timestamp"),
      signature: request.headers.get("svix-signature"),
    },
    secret,
  );
  if (!valid) return NextResponse.json({ status: "unauthorized" }, { status: 401 });

  let event: ResendEvent;
  try {
    event = JSON.parse(raw) as ResendEvent;
  } catch {
    return NextResponse.json({ status: "bad_request" }, { status: 400 });
  }

  const eventId = `resend:${request.headers.get("svix-id")}`;
  const type = String(event.type ?? "unknown").slice(0, 60);
  try {
    await db.emailEvent.create({
      data: { id: eventId, source: "resend", type, payload: event as unknown as Prisma.InputJsonValue },
    });
  } catch (err) {
    if (isUniqueViolation(err)) return NextResponse.json({ status: "duplicate" });
    throw err;
  }

  try {
    const next = WEBHOOK_STATUS[type];
    const providerId = event.data?.email_id;
    let message: Awaited<ReturnType<typeof db.emailMessage.findUnique>> = null;
    if (next && providerId) {
      message = await db.emailMessage.findUnique({ where: { providerId } });
      if (message) {
        if (canAdvance(message.status, next)) {
          const bounceNote = event.data?.bounce?.message ?? event.data?.reason ?? null;
          await db.emailMessage.updateMany({
            // Guarded by the status we read, so a concurrent webhook cannot be undone.
            where: { id: message.id, status: message.status },
            data: {
              status: next,
              ...(next === "delivered" ? { deliveredAt: new Date() } : {}),
              ...(bounceNote && (next === "bounced" || next === "failed") ? { error: String(bounceNote).slice(0, 500) } : {}),
            },
          });
        }
      }

      // Resend sends `to`; fall back to the stored recipients if it is missing.
      const stored = Array.isArray(message?.toAddresses) ? (message!.toAddresses as string[]) : [];
      const recipients = ([] as string[]).concat(event.data?.to ?? stored).map((a) => String(a).toLowerCase());
      if (type === "email.complained") {
        for (const to of recipients) await suppress(to, "complaint", "Spam complaint");
      } else if (type === "email.bounced" && String(event.data?.bounce?.type ?? "").toLowerCase() === "permanent") {
        for (const to of recipients) await suppress(to, "bounce", event.data?.bounce?.message ?? "Hard bounce");
      }
    }
  } catch (err) {
    // Let Resend retry: forget that we saw it.
    await db.emailEvent.delete({ where: { id: eventId } }).catch(() => undefined);
    console.error("[email] webhook processing failed:", err);
    return NextResponse.json({ status: "error" }, { status: 500 });
  }

  return NextResponse.json({ status: "ok" });
}
