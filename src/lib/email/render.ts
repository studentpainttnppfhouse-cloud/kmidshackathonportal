import { escapeHtml, parseBlocks, renderMarkdown, stripInline } from "@/lib/markdown";

/** Pure rendering for outgoing email. No database, no network. */

export const EMAIL_DOMAIN = "kmidshackportal.com";
export const SUPPORT_ADDRESS = `support@${EMAIL_DOMAIN}`;

export type Personalization = { name?: string | null; team?: string | null; teamCode?: string | null };
export type FooterKind = "conversation" | "bulk" | "automated";

/** Markdown marker characters are removed from values so a name cannot add formatting. */
function cleanValue(value: string | null | undefined): string {
  return (value ?? "").replace(/[*_`~=^\[\]\\]/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Replaces {{name}}, {{team}} and {{teamCode}}. Unknown tokens stay as typed.
 * Values are plain text: when the result goes through `renderMarkdown` it is
 * HTML-escaped there, so a value can never inject markup.
 */
export function applyTokens(source: string, p: Personalization): string {
  const values: Record<string, string> = {
    name: cleanValue(p.name) || "there",
    team: cleanValue(p.team),
    teamcode: cleanValue(p.teamCode),
  };
  return source.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (whole, key: string) => {
    const v = values[key.toLowerCase()];
    return v === undefined ? whole : v;
  });
}

/** Same substitution for a subject line: plain text, header-safe. */
export function subjectWithTokens(subject: string, p: Personalization): string {
  return applyTokens(subject, p).replace(/[\r\n]+/g, " ").trim().slice(0, 300);
}

export function messageIdHeader(messageId: string): string {
  return `<m.${messageId}@${EMAIL_DOMAIN}>`;
}

export function replyToAddress(replyToken: string): string {
  return `support+${replyToken}@${EMAIL_DOMAIN}`;
}

/** Parses `Name <a@b.c>` or `a@b.c`. */
export function parseFrom(from: string): { name: string | null; address: string } {
  const m = from.match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/);
  if (m) return { name: m[1]?.trim() || null, address: m[2].trim().toLowerCase() };
  return { name: null, address: from.trim().toLowerCase() };
}

export function supportFrom(): string {
  return process.env.MAIL_SUPPORT_FROM?.trim() || `KMIDS Hack Portal Support <${SUPPORT_ADDRESS}>`;
}

function footerLines(kind: FooterKind, unsubscribeUrl?: string | null): { html: string; text: string } {
  if (kind === "bulk") {
    const link = unsubscribeUrl ? escapeHtml(unsubscribeUrl) : null;
    return {
      html: link
        ? `You are getting this email from the KMIDS Hackathon team. <a href="${link}" style="color:#e0457b">Unsubscribe</a> from group emails.`
        : "You are getting this email from the KMIDS Hackathon team.",
      text: unsubscribeUrl
        ? `You are getting this email from the KMIDS Hackathon team.\nUnsubscribe from group emails: ${unsubscribeUrl}`
        : "You are getting this email from the KMIDS Hackathon team.",
    };
  }
  if (kind === "automated") {
    const line = `This address does not receive replies. For help, email ${SUPPORT_ADDRESS}.`;
    return { html: escapeHtml(line), text: line };
  }
  const line = "KMIDS Hackathon team. Just reply to this email to answer us.";
  return { html: line, text: line };
}

export function markdownToText(markdown: string): string {
  const out: string[] = [];
  for (const b of parseBlocks(markdown, { breaks: true })) {
    switch (b.type) {
      case "heading":
      case "paragraph":
        out.push(stripInline(b.text));
        break;
      case "list":
        out.push(b.items.map((item, i) => `${b.ordered ? `${i + 1}.` : "-"} ${stripInline(item)}`).join("\n"));
        break;
      case "quote":
        out.push(stripInline(b.text).split("\n").map((l) => `> ${l}`).join("\n"));
        break;
      case "code":
        out.push(b.text);
        break;
      case "rule":
        out.push("----");
        break;
    }
  }
  return out.join("\n\n");
}

export function renderEmail(input: {
  markdown: string;
  personalization?: Personalization;
  footer: FooterKind;
  unsubscribeUrl?: string | null;
}): { html: string; text: string } {
  const source = applyTokens(input.markdown, input.personalization ?? {});
  return renderPersonalised(source, input.footer, input.unsubscribeUrl);
}

/** For markdown whose tokens are already filled in (the outbox stores it that way). */
export function renderPersonalised(
  source: string,
  footer: FooterKind,
  unsubscribe?: string | null,
): { html: string; text: string } {
  const body = renderMarkdown(source, { breaks: true })
    .replace(/<p>/g, '<p style="margin:0 0 14px">')
    .replace(/<ul>/g, '<ul style="margin:0 0 14px;padding-left:22px">')
    .replace(/<ol>/g, '<ol style="margin:0 0 14px;padding-left:22px">')
    .replace(/<a /g, '<a style="color:#e0457b" ')
    .replace(/<blockquote>/g, '<blockquote style="margin:0 0 14px;padding-left:12px;border-left:3px solid #e0457b;color:#555">');
  const f = footerLines(footer, unsubscribe);
  const html = `<!doctype html><html><body style="margin:0;background:#f6f6f8;font-family:Arial,Helvetica,sans-serif;color:#111">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border-top:4px solid #e0457b">
<tr><td style="padding:28px 28px 8px;font-size:16px;line-height:1.55">${body}</td></tr>
<tr><td style="padding:8px 28px 24px;font-size:12px;line-height:1.5;color:#777;border-top:1px solid #eee">${f.html}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${markdownToText(source)}\n\n--\n${f.text}\n`;
  return { html, text };
}

/** Appended to automated messages (password reset and so on). */
export function automatedFooter(html: string, text: string): { html: string; text: string } {
  const f = footerLines("automated");
  const block = `<p style="margin:16px 0 0;text-align:center;font-size:12px;color:#777;font-family:Arial,Helvetica,sans-serif">${f.html}</p>`;
  const withHtml = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${block}</body>`) : html + block;
  return { html: withHtml, text: `${text}\n\n--\n${f.text}\n` };
}
