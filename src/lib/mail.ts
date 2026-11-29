import "server-only";
import { db } from "@/lib/db";
import { sendOne } from "@/lib/email/resend";
import { automatedFooter, messageIdHeader, parseFrom } from "@/lib/email/render";
import { newId } from "@/lib/email/tokens";

/**
 * Outgoing email through Resend (https://resend.com), called over plain HTTPS
 * so there is no extra package. Off unless RESEND_API_KEY is set; callers fall
 * back to the admin flow when `mailEnabled()` is false or sending fails.
 */

const DEFAULT_FROM = "KMIDS Hack Portal <no-reply@kmidshackportal.com>";

export function mailEnabled(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

/**
 * Removes secret link codes from the copy of an automated email that is kept
 * in the Sent folder. Reset links, team links and invite links are bearer
 * secrets: staff who can read Sent (heads and up) could otherwise copy one,
 * or recover it character by character with the search box, and take over the
 * owner's account or a team's submission. The recipient still gets the real
 * link; only our stored copy is redacted.
 */
export function redactSecretLinks(text: string): string {
  return text.replace(/\/(reset|invite|join|team)\/[A-Za-z0-9_-]{8,}/g, "/$1/[private link removed]");
}

export async function sendMail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false;
  const id = newId();
  const from = process.env.MAIL_FROM || DEFAULT_FROM;
  const footed = automatedFooter(html, text);
  const result = await sendOne({
    from,
    to: [to],
    replyTo: process.env.MAIL_REPLY_TO || undefined,
    subject,
    html: footed.html,
    text: footed.text,
    headers: { "Message-ID": messageIdHeader(id) },
    idempotencyKey: `auto-${id}`,
  });
  if (!result.ok) console.error("[mail] Resend refused or could not send the email:", result.status ?? "", result.error);

  // Keep a record so automated mail shows up in Sent with its delivery status.
  try {
    const parsed = parseFrom(from);
    await db.emailMessage.create({
      data: {
        id,
        direction: "out",
        status: result.ok ? "sent" : "failed",
        fromAddress: parsed.address,
        fromName: parsed.name,
        toAddresses: [to.toLowerCase()],
        subject: subject.slice(0, 300),
        bodyText: redactSecretLinks(footed.text),
        messageIdHeader: messageIdHeader(id),
        providerId: result.ok ? result.id : null,
        idempotencyKey: `auto-${id}`,
        sentById: null,
        error: result.ok ? null : result.error.slice(0, 500),
        attempts: 1,
        sentAt: result.ok ? new Date() : null,
      },
    });
  } catch (err) {
    console.error("[mail] Could not log the automated email:", err);
  }
  return result.ok;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function resetEmail(name: string, url: string, origin: string, minutes: number) {
  const n = escapeHtml(name);
  const u = escapeHtml(url);
  const logo = escapeHtml(`${origin}/hack-logo-black.png`);
  const html = `<!doctype html><html><body style="margin:0;background:#f6f6f8;font-family:Arial,Helvetica,sans-serif;color:#111">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:12px;padding:32px">
<tr><td align="center" style="padding-bottom:24px"><img src="${logo}" alt="HACK" height="40" style="height:40px"></td></tr>
<tr><td style="font-size:16px;line-height:1.5">
<p style="margin:0 0 12px">Hi ${n},</p>
<p style="margin:0 0 20px">Someone asked to reset the password for your KMIDS Hack Portal account. Click the button to choose a new one.</p>
<p style="margin:0 0 24px;text-align:center"><a href="${u}" style="display:inline-block;background:#e0457b;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold">Reset password</a></p>
<p style="margin:0 0 12px;font-size:14px;color:#555">The link works once and expires in ${minutes} minutes. If the button does not work, copy this into your browser:<br><a href="${u}" style="color:#e0457b;word-break:break-all">${u}</a></p>
<p style="margin:0;font-size:14px;color:#555">If you did not ask for this, you can ignore this email. Your password stays the same.</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `Hi ${name},\n\nSomeone asked to reset the password for your KMIDS Hack Portal account.\nOpen this link to choose a new one (works once, expires in ${minutes} minutes):\n\n${url}\n\nIf you did not ask for this, ignore this email. Your password stays the same.`;
  return { subject: "Reset your KMIDS Hack Portal password", html, text };
}
