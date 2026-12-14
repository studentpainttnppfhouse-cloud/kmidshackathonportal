/**
 * Payment slip QR check: the pure part. No AI, no network, no database.
 *
 * Thai banking apps print a small QR code on every transfer slip. It follows
 * the Bank of Thailand "slip verification" layout, the same TLV style as
 * PromptPay (EMVCo): two-digit tag, two-digit length, value. For example
 *
 *   0046 0006000001 0103014 0225 2026121412345678ABCDEFGHIJ  5102TH  9104XXXX
 *   ^tag 00 (len 46)  ^API id  ^sending bank ^transaction ref  ^country ^CRC
 *
 * What this can prove: the QR is in the bank slip format, its checksum is
 * right, and it names a sending bank and a transaction reference. A slip made
 * in an image editor usually has no QR, a copied QR from another slip, or a
 * QR that does not decode. What it cannot prove: that the money arrived. The
 * QR holds no amount and no recipient. Staff still confirm against the school
 * account, using the reference shown here.
 */

/** Sending bank codes used in Thai slip QRs (Bank of Thailand bank codes). */
export const THAI_BANKS: Record<string, string> = {
  "002": "Bangkok Bank",
  "004": "Kasikornbank",
  "006": "Krungthai Bank",
  "011": "TMBThanachart (ttb)",
  "014": "Siam Commercial Bank",
  "017": "Citibank",
  "018": "Sumitomo Mitsui",
  "020": "Standard Chartered",
  "022": "CIMB Thai",
  "024": "UOB",
  "025": "Krungsri",
  "030": "Government Savings Bank",
  "031": "HSBC",
  "033": "Government Housing Bank",
  "034": "BAAC",
  "035": "EXIM Thailand",
  "039": "Mizuho",
  "045": "BNP Paribas",
  "052": "Bank of China",
  "065": "Thanachart",
  "066": "Islamic Bank of Thailand",
  "067": "Tisco",
  "069": "Kiatnakin Phatra",
  "070": "ICBC Thai",
  "071": "Thai Credit Bank",
  "073": "LH Bank",
  "080": "Sumitomo Mitsui Trust",
  "098": "SME Development Bank",
};

export type SlipQr = {
  /** The raw text inside the QR, for staff to compare by eye. */
  raw: string;
  /** True when the text is in the bank slip TLV layout. */
  slipFormat: boolean;
  /** True when the CRC16 at the end matches the rest of the text. */
  checksumOk: boolean;
  apiId: string;
  bankCode: string;
  bankName: string;
  transRef: string;
  country: string;
};

export type SlipQrVerdict =
  /** Bank slip QR, checksum right. */
  | "valid"
  /** Looks like a slip QR, but the checksum is wrong: edited or retyped. */
  | "bad_checksum"
  /** A QR was found but it is not a slip QR (a PromptPay pay-to QR, a link). */
  | "not_slip_qr"
  /** No QR could be read from the image. */
  | "no_qr"
  /** Not checked: link, PDF, missing file, and so on. */
  | "skipped";

export type SlipQrCheck = {
  verdict: SlipQrVerdict;
  summary: string;
  qr: SlipQr | null;
  /** Things staff should look at. */
  notes: string[];
  /** The reference the team typed matches the QR. null if either is missing. */
  referenceMatches: boolean | null;
  /** The amount the team typed equals the fee. null if unknown. */
  amountMatches: boolean | null;
};

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), as PromptPay and slip QRs use. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Splits TLV text into tag → value. Returns null if the lengths do not add up. */
export function parseTlv(text: string): Map<string, string> | null {
  const out = new Map<string, string>();
  let i = 0;
  while (i < text.length) {
    if (i + 4 > text.length) return null;
    const tag = text.slice(i, i + 2);
    const len = Number(text.slice(i + 2, i + 4));
    if (!/^\d\d$/.test(tag) || !/^\d\d$/.test(text.slice(i + 2, i + 4))) return null;
    const value = text.slice(i + 4, i + 4 + len);
    if (value.length !== len) return null;
    out.set(tag, value);
    i += 4 + len;
  }
  return out;
}

/** Reads a decoded QR string as a bank slip QR. Never throws. */
export function parseSlipQr(raw: string): SlipQr {
  const text = raw.trim();
  const empty: SlipQr = {
    raw: text.slice(0, 300), slipFormat: false, checksumOk: false,
    apiId: "", bankCode: "", bankName: "", transRef: "", country: "",
  };
  const top = parseTlv(text);
  if (!top) return empty;
  const inner = top.get("00");
  const crc = top.get("91");
  if (!inner || !crc) return empty;
  const sub = parseTlv(inner);
  if (!sub) return empty;
  const apiId = sub.get("00") ?? "";
  const bankCode = sub.get("01") ?? "";
  const transRef = sub.get("02") ?? "";
  // The CRC covers everything up to and including "9104".
  const at = text.lastIndexOf("9104");
  const checksumOk = at >= 0 && at + 8 === text.length && crc16(text.slice(0, at + 4)) === crc.toUpperCase();
  return {
    ...empty,
    slipFormat: /^\d{6}$/.test(apiId) && /^\d{3}$/.test(bankCode) && transRef.length >= 8,
    checksumOk,
    apiId,
    bankCode,
    bankName: THAI_BANKS[bankCode] ?? (bankCode ? `Bank code ${bankCode}` : ""),
    transRef,
    country: top.get("51") ?? "",
  };
}

const plain = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, "");

/**
 * Turns what was decoded (or not) into a verdict for staff, comparing with
 * what the team typed and the fee.
 */
export function judgeSlipQr(
  decoded: string[] | null,
  claim: { reference: string; amount: string; fee: string },
): SlipQrCheck {
  const fee = Number.parseFloat(claim.fee);
  const paid = Number.parseFloat(claim.amount);
  const amountMatches = Number.isFinite(fee) && Number.isFinite(paid) ? Math.abs(fee - paid) < 0.01 : null;
  const notes: string[] = [];
  if (amountMatches === false) notes.push(`The team typed ${claim.amount} THB, but the fee is ${claim.fee} THB.`);

  if (decoded === null) {
    return { verdict: "skipped", summary: "", qr: null, notes, referenceMatches: null, amountMatches };
  }
  if (decoded.length === 0) {
    notes.push("No QR code could be read. Real bank slips almost always have one. Check the slip by hand.");
    return {
      verdict: "no_qr",
      summary: "No QR code found on the slip.",
      qr: null, notes, referenceMatches: null, amountMatches,
    };
  }
  const parsed = decoded.map(parseSlipQr);
  const qr = parsed.find((q) => q.slipFormat && q.checksumOk) ?? parsed.find((q) => q.slipFormat) ?? parsed[0];

  if (!qr.slipFormat) {
    notes.push("The QR on this image is not a bank slip QR. It may be a pay-to QR or a link, not a transfer receipt.");
    return { verdict: "not_slip_qr", summary: "The QR is not a bank slip QR.", qr, notes, referenceMatches: null, amountMatches };
  }

  let referenceMatches: boolean | null = null;
  const typed = plain(claim.reference);
  if (typed.length >= 4) {
    const ref = plain(qr.transRef);
    referenceMatches = ref.includes(typed) || typed.includes(ref);
    if (!referenceMatches) notes.push(`The reference the team typed (${claim.reference}) is not the one in the QR (${qr.transRef}).`);
  }
  if (qr.country && qr.country !== "TH") notes.push(`The QR country is ${qr.country}, not TH.`);

  if (!qr.checksumOk) {
    notes.push("The QR checksum is wrong. The QR may have been edited or made by hand.");
    return { verdict: "bad_checksum", summary: "Slip QR found, but its checksum is wrong.", qr, notes, referenceMatches, amountMatches };
  }
  return {
    verdict: "valid",
    summary: `Real bank slip QR from ${qr.bankName}. Confirm reference ${qr.transRef} in the school account, then confirm payment.`,
    qr, notes, referenceMatches, amountMatches,
  };
}
