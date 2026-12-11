/**
 * Payment slip check: the pure part (prompt, parsing, comparing). No database
 * and no network, so it can be tested on its own.
 *
 * The check is a hint for staff, never a decision. It never changes a team's
 * payment status; staff still confirm the money arrived in the school account.
 */

export const SLIP_STAGE = "SLIP";

export type SlipExpected = {
  amount: number | null;
  payeeName: string;
  bankName: string;
  accountNumber: string;
  /** What the team typed on the form. */
  claimedAmount: string;
  claimedDate: string;
  claimedTime: string;
  claimedReference: string;
  payerName: string;
};

export type SlipExtracted = {
  isTransferSlip: boolean;
  amount: number | null;
  currency: string;
  recipientName: string;
  recipientAccount: string;
  senderName: string;
  transferDate: string;
  transferTime: string;
  reference: string;
  editingSigns: string[];
};

export type SlipVerdict = "looks_ok" | "check_carefully" | "not_a_slip";

export type SlipCheck = {
  /** done: Gemini answered. skipped: nothing to check or no key. error: the check failed, nothing else did. */
  status: "done" | "skipped" | "error";
  verdict: SlipVerdict | null;
  summary: string;
  reasons: string[];
  extracted: SlipExtracted | null;
  model: string;
  checkedAt: string;
};

/** The JSON shape Gemini must answer in. */
export const SLIP_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    isTransferSlip: { type: "BOOLEAN" },
    amount: { type: "NUMBER", nullable: true },
    currency: { type: "STRING" },
    recipientName: { type: "STRING" },
    recipientAccount: { type: "STRING" },
    senderName: { type: "STRING" },
    transferDate: { type: "STRING", description: "YYYY-MM-DD if readable, else empty" },
    transferTime: { type: "STRING", description: "HH:MM 24-hour if readable, else empty" },
    reference: { type: "STRING" },
    editingSigns: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["isTransferSlip", "amount", "currency", "recipientName", "recipientAccount", "senderName", "transferDate", "transferTime", "reference", "editingSigns"],
} as const;

export function slipPrompt(e: SlipExpected): string {
  return [
    "You are helping school staff check a Thai bank transfer slip (or a PDF receipt) for a competition registration fee.",
    "Read only what is printed in the image. Do not guess. Use an empty string or null for anything you cannot read.",
    "Thai slips often mask account numbers (for example xxx-x-x0770-x) and may use the Buddhist year (2569 = 2026, 2570 = 2027). Give dates in the Gregorian calendar.",
    "In editingSigns, list concrete visual signs that the slip may have been edited or is not a real banking app slip: mismatched fonts or sizes in the amount or names, misaligned digits, blurred or pasted areas, a missing QR code or reference where the bank normally prints one, impossible dates. Leave it empty if you see none. Do not list a sign just because the image is a photo or a screenshot.",
    `Set isTransferSlip to false if the image is not a payment slip or receipt at all.`,
    "",
    "For context only, the school expects:",
    `- amount: ${e.amount ?? "unknown"} THB`,
    `- recipient: ${e.payeeName || "unknown"} at ${e.bankName || "unknown bank"}, account ${e.accountNumber || "unknown"}`,
    `The team says they paid ${e.claimedAmount || "?"} THB on ${e.claimedDate || "?"} at ${e.claimedTime || "?"}, payer ${e.payerName || "?"}, reference ${e.claimedReference || "none given"}.`,
    "Report what the slip shows, even when it differs from these.",
  ].join("\n");
}

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Turns Gemini's JSON text into a safe object, or null if it is not usable. */
export function parseExtracted(text: string): SlipExtracted | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const amount = typeof raw.amount === "number" && Number.isFinite(raw.amount) ? raw.amount : null;
  return {
    isTransferSlip: raw.isTransferSlip === true,
    amount,
    currency: str(raw.currency, 10),
    recipientName: str(raw.recipientName),
    recipientAccount: str(raw.recipientAccount, 60),
    senderName: str(raw.senderName),
    transferDate: str(raw.transferDate, 20),
    transferTime: str(raw.transferTime, 10),
    reference: str(raw.reference, 80),
    editingSigns: Array.isArray(raw.editingSigns) ? raw.editingSigns.map((s) => str(s, 300)).filter(Boolean).slice(0, 8) : [],
  };
}

const digits = (s: string) => s.replace(/\D/g, "");
const plainName = (s: string) => s.toLowerCase().replace(/[\s.()\-_,]/g, "");

/** True when the masked account on a slip fits the school's account number. */
export function accountFits(slip: string, expected: string): boolean | null {
  const want = digits(expected);
  if (!want || !slip.trim()) return null;
  // Line both up digit by digit; masked positions (x, *, •) match anything.
  const cleaned = slip.replace(/[\s-]/g, "").toLowerCase();
  if (cleaned.length !== want.length) {
    // Different lengths: fall back to the visible digits appearing in order.
    const seen = digits(slip);
    return seen.length >= 3 ? want.includes(seen) : null;
  }
  for (let i = 0; i < want.length; i += 1) {
    const c = cleaned[i];
    if (/\d/.test(c) && c !== want[i]) return false;
  }
  return true;
}

/** Compares what Gemini read with what the school expects, in plain words. */
export function judgeSlip(x: SlipExtracted, e: SlipExpected): { verdict: SlipVerdict; reasons: string[] } {
  if (!x.isTransferSlip) return { verdict: "not_a_slip", reasons: ["This does not look like a payment slip or receipt."] };
  const reasons: string[] = [];
  if (x.amount === null) reasons.push("The amount could not be read.");
  else if (e.amount !== null && Math.abs(x.amount - e.amount) > 0.009) reasons.push(`The slip shows ${x.amount} THB, not ${e.amount} THB.`);
  if (x.currency && !/thb|baht|บาท|฿/i.test(x.currency)) reasons.push(`The currency looks like ${x.currency}, not THB.`);
  const account = accountFits(x.recipientAccount, e.accountNumber);
  if (account === false) reasons.push(`The recipient account (${x.recipientAccount}) does not match ${e.accountNumber}.`);
  if (account === null && e.accountNumber) reasons.push("The recipient account could not be read.");
  if (e.payeeName && x.recipientName) {
    const want = plainName(e.payeeName);
    const got = plainName(x.recipientName);
    // Slips shorten long names, so a clear shared start is enough.
    const overlap = got.length >= 6 && (want.includes(got.slice(0, 6)) || got.includes(want.slice(0, 6)));
    if (!overlap) reasons.push(`The recipient name (${x.recipientName}) does not look like ${e.payeeName}.`);
  }
  if (e.claimedDate && x.transferDate && x.transferDate !== e.claimedDate) {
    reasons.push(`The slip date (${x.transferDate}) differs from the date the team gave (${e.claimedDate}).`);
  }
  if (e.claimedReference && x.reference && digits(e.claimedReference) && !digits(x.reference).includes(digits(e.claimedReference))) {
    reasons.push("The reference on the slip differs from the one the team typed.");
  }
  for (const sign of x.editingSigns) reasons.push(`Possible editing: ${sign}`);
  return { verdict: reasons.length ? "check_carefully" : "looks_ok", reasons };
}

export function summaryFor(verdict: SlipVerdict): string {
  switch (verdict) {
    case "looks_ok":
      return "The slip looks consistent with the expected payment. Still confirm the money arrived in the school account.";
    case "check_carefully":
      return "Some details need a closer look. Check the slip by hand and confirm against the school account.";
    case "not_a_slip":
      return "The upload does not look like a payment slip. Check it by hand.";
  }
}
