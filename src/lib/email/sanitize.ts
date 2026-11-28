/**
 * Turns inbound mail into text that is safe to show.
 *
 * Inbound HTML is written by strangers. It is never put on the page as HTML.
 * When a message has only an HTML part, it is converted to plain text here,
 * and React then prints it as text. Pure functions, no database.
 */

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-",
  lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', hellip: "...", copy: "(c)", reg: "(R)", bull: "-", middot: "-", trade: "(TM)",
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "";
      if (code === 0xa0) return " ";
      if (code < 32 && code !== 9 && code !== 10) return "";
      return String.fromCodePoint(code);
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

function safeLink(href: string): string | null {
  const value = decodeEntities(href).trim();
  return /^(https?:\/\/|mailto:)/i.test(value) ? value.slice(0, 500) : null;
}

/** HTML to plain text. Keeps line breaks and shows links as "text (url)". */
export function htmlToText(html: string): string {
  let s = String(html ?? "");
  s = s.replace(/<!--[\s\S]*?(-->|$)/g, "");
  s = s.replace(/<(script|style|head|title|noscript|template|object|embed|iframe|svg)\b[^>]*>[\s\S]*?(<\/\1\s*>|$)/gi, "");
  s = s.replace(
    /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi,
    (_m, d: string | undefined, sq: string | undefined, u: string | undefined, inner: string) => {
      const url = safeLink(d ?? sq ?? u ?? "");
      const label = inner.replace(/<[^>]*>/g, "").trim();
      if (!url) return label;
      const plain = decodeEntities(label);
      if (!plain || plain === url || plain === url.replace(/^mailto:/i, "")) return url;
      return `${label} (${url})`;
    },
  );
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<li\b[^>]*>/gi, "\n- ");
  s = s.replace(/<\/(p|div|tr|h[1-6]|blockquote|ul|ol|table|section|article|pre)\s*>/gi, "\n\n");
  s = s.replace(/<\/(td|th)\s*>/gi, " ");
  s = s.replace(/<\/?[a-zA-Z!?][^>]*>/g, "");
  s = decodeEntities(s);
  return tidy(s);
}

/** Collapses runs of blank lines and trailing spaces. */
export function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200b\u2028\u2029]/g, "")
    .replace(/[ \t\u00a0]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** What to show for a message: its text part, or its HTML turned into text. */
export function messageText(m: { bodyText?: string | null; bodyHtml?: string | null; bodyMarkdown?: string | null }): string {
  if (m.bodyText && m.bodyText.trim()) return tidy(m.bodyText);
  if (m.bodyHtml && m.bodyHtml.trim()) return htmlToText(m.bodyHtml);
  if (m.bodyMarkdown && m.bodyMarkdown.trim()) return tidy(m.bodyMarkdown);
  return "";
}

const ON_WROTE = /^on\s.{4,300}\swrote:\s*$/i;
const ORIGINAL = /^-{2,}\s*(original message|forwarded message)\s*-{2,}\s*$/i;
const HEADER_BLOCK = /^(from|sent|date|to|subject):\s/i;

/** Splits a reply into what the person wrote and the older mail quoted under it. */
export function splitQuoted(text: string): { body: string; quoted: string } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let cut = -1;
  for (let i = 0; i < lines.length && cut < 0; i++) {
    const line = lines[i].trim();
    const joined = `${line} ${(lines[i + 1] ?? "").trim()}`.trim();
    if (ON_WROTE.test(line) || (/^on\s/i.test(line) && ON_WROTE.test(joined))) cut = i;
    else if (ORIGINAL.test(line)) cut = i;
    else if (/^from:\s/i.test(line) && lines.slice(i + 1, i + 5).some((l) => HEADER_BLOCK.test(l.trim()))) cut = i;
    else if (line.startsWith(">")) {
      const rest = lines.slice(i).filter((l) => l.trim());
      if (rest.every((l) => l.trim().startsWith(">"))) cut = i;
    }
  }
  if (cut <= 0) return { body: text.trim(), quoted: "" };
  const body = lines.slice(0, cut).join("\n").trim();
  if (!body) return { body: text.trim(), quoted: "" };
  return { body, quoted: lines.slice(cut).join("\n").trim() };
}

/** One short line for a list row, without quoted history. */
export function snippetOf(text: string, max = 140): string {
  const { body } = splitQuoted(text);
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
