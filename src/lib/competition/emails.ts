import { formatDue, type ConsentPart } from "@/lib/competition/consent";

/** Email builders for the consent forms. Everything is HTML-escaped. */

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function consentEmail(part: ConsentPart, team: { teamCode: string; teamName: string }, url: string, due?: string) {
  const what = part === 1 ? "Round 1" : "Round 2 (the on-site final, 20-21 March 2027 at KMIDS)";
  const subject = `Consent form ready (Round ${part}): ${team.teamCode}`;
  const dueText = due ? `Please sign by ${formatDue(due)}.` : "";
  const text =
    `Your team ${team.teamName} (${team.teamCode}) has a consent form ready for ${what}.\n\n` +
    `Each member signs. Members under 18 sign with a parent or guardian. Members who are 18 or older may sign alone.\n` +
    `${dueText ? dueText + "\n" : ""}\nOpen your team's private page:\n${url}\n\n` +
    `Anyone with this link can sign for your team, so keep it within your team. ` +
    `This link replaces any earlier link we sent you.`;
  const html =
    `<p>Your team <strong>${esc(team.teamName)}</strong> (${esc(team.teamCode)}) has a consent form ready for ${esc(what)}.</p>` +
    `<p>Each member signs. Members under 18 sign with a parent or guardian. Members who are 18 or older may sign alone.</p>` +
    (dueText ? `<p>${esc(dueText)}</p>` : "") +
    `<p><a href="${esc(url)}">Open your team's private page</a></p>` +
    `<p style="word-break:break-all"><a href="${esc(url)}">${esc(url)}</a></p>` +
    `<p>Anyone with this link can sign for your team, so keep it within your team. This link replaces any earlier link we sent you.</p>`;
  return { subject, html, text };
}
