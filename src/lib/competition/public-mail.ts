import "server-only";
import { mailEnabled, sendMail } from "@/lib/mail";
export type RegisterState = {
  error?: string;
  field?: string;
  done?: {
    teamCode: string;
    teamName: string;
    receipt: string;
    continueUrl: string;
    emailed: boolean;
  };
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function emailLink(to: string, code: string, teamName: string, url: string): Promise<boolean> {
  if (!mailEnabled()) return false;
  const subject = `KMIDS Hackathon 2027: your team link (${code})`;
  const text =
    `Your team ${teamName} is registered as ${code}.\n\n` +
    `Use this private link to submit your Round 1 work before the deadline:\n${url}\n\n` +
    `Anyone with this link can submit for your team, so keep it within your team.`;
  const html =
    `<p>Your team <strong>${escapeHtml(teamName)}</strong> is registered as <strong>${escapeHtml(code)}</strong>.</p>` +
    `<p>Use this private link to submit your Round 1 work before the deadline:</p>` +
    `<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>` +
    `<p>Anyone with this link can submit for your team, so keep it within your team.</p>`;
  return sendMail(to, subject, html, text);
}

// ---------------------------------------------------------------------------
