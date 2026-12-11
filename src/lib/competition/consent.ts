import { z } from "zod";
import { keyQuestionIds, type CAnswers, type CompetitionSettings, type Track } from "@/lib/competition/schema";

/**
 * Consent forms: two parts per team, signed per member. Pure rules only, so
 * they can be tested without a database.
 *
 * Part 1 is for Round 1 (stage "C1"). Part 2 is for the on-site final (stage
 * "C2"). Each member's guardian signs once per part.
 */

export type ConsentPart = 1 | 2;
export const CONSENT_STAGE: Record<ConsentPart, "C1" | "C2"> = { 1: "C1", 2: "C2" };

export function parsePart(value: unknown): ConsentPart | null {
  const n = Number(value);
  return n === 1 || n === 2 ? n : null;
}

type TeamLike = { registrationStatus: string; finalist: boolean };
type ConsentSettings = Pick<CompetitionSettings, "consentApproved" | "consentRound1Text" | "consentRound2Text">;

export type PartState = { open: boolean; reason: string };

/** Whether a part can be signed right now, and if not, why in plain words. */
export function consentPartState(part: ConsentPart, settings: ConsentSettings, team: TeamLike): PartState {
  const text = part === 1 ? settings.consentRound1Text : settings.consentRound2Text;
  if (team.registrationStatus === "rejected" || team.registrationStatus === "withdrawn") {
    return { open: false, reason: "This registration is no longer active." };
  }
  if (part === 1 && team.registrationStatus !== "accepted") {
    return { open: false, reason: "Opens once the organizers confirm your registration." };
  }
  if (part === 2 && !team.finalist) {
    return { open: false, reason: "Only for teams selected for the final." };
  }
  if (!settings.consentApproved || text.trim() === "") {
    return { open: false, reason: "The organizers have not published this form yet." };
  }
  return { open: true, reason: "" };
}

export function consentOpen(part: ConsentPart, settings: ConsentSettings, team: TeamLike): boolean {
  return consentPartState(part, settings, team).open;
}

// ---------------------------------------------------------------------------
// Entry validation
// ---------------------------------------------------------------------------

export const consentEntrySchema = z.object({
  guardianName: z.string().trim().min(2, "Enter the guardian's full name.").max(200),
  relationship: z.string().trim().min(2, "Enter the guardian's relationship to the student.").max(80),
  guardianPhone: z
    .string()
    .trim()
    .max(30)
    .regex(/^\+?[0-9][0-9 ()-]{6,24}$/, "Enter a phone number, for example +66 81 234 5678."),
  guardianEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address."),
  agreed: z.literal(true, { error: "Tick the box to confirm you have read and agree." }),
});
export type ConsentEntryInput = z.infer<typeof consentEntrySchema>;

export type StoredConsentEntry = {
  guardianName: string;
  relationship: string;
  guardianPhone: string;
  guardianEmail: string;
  studentName: string;
  agreed: true;
  signedAt: string;
  guardianSignatureId: string;
  studentSignatureId: string;
  /** The exact consent text shown when this entry was signed. Older entries have none. */
  signedText?: string;
};
export type ConsentPayload = { members?: Record<string, StoredConsentEntry> };

// ---------------------------------------------------------------------------
// Signature images
// ---------------------------------------------------------------------------

export const SIGNATURE_MAX_BYTES = 200 * 1024;
export const SIGNATURE_MIN_BYTES = 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PREFIX = "data:image/png;base64,";

export function parseSignatureDataUrl(value: string): { ok: true; bytes: Uint8Array } | { ok: false; error: string } {
  if (typeof value !== "string" || !value.startsWith(PREFIX)) {
    return { ok: false, error: "Please draw the signature again." };
  }
  const b64 = value.slice(PREFIX.length);
  // Reject oversized input before decoding it.
  if (b64.length > Math.ceil((SIGNATURE_MAX_BYTES * 4) / 3) + 8) {
    return { ok: false, error: "That signature is too large. Please draw it again." };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, error: "Please draw the signature again." };
  const bytes = new Uint8Array(Buffer.from(b64, "base64"));
  if (bytes.byteLength > SIGNATURE_MAX_BYTES) return { ok: false, error: "That signature is too large. Please draw it again." };
  if (!PNG_MAGIC.every((b, i) => bytes[i] === b)) return { ok: false, error: "Please draw the signature again." };
  if (bytes.byteLength < SIGNATURE_MIN_BYTES) return { ok: false, error: "The signature looks empty. Please sign in the box." };
  return { ok: true, bytes };
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export function consentStatus(payload: unknown, memberCount: number) {
  const members = ((payload as ConsentPayload | null | undefined)?.members ?? {}) as Record<string, StoredConsentEntry | undefined>;
  const perMember = Array.from({ length: memberCount }, (_, i) => {
    const entry = members[String(i + 1)];
    return { n: i + 1, signed: Boolean(entry?.signedAt), signedAt: entry?.signedAt ?? null };
  });
  return { perMember, signedCount: perMember.filter((m) => m.signed).length, memberCount };
}

/** "2 of 3" for a part. */
export function consentSummary(
  submissions: { stage: string; payload: unknown }[],
  memberCount: number,
  part: ConsentPart,
): string {
  const row = submissions.find((s) => s.stage === CONSENT_STAGE[part]);
  return `${consentStatus(row?.payload, memberCount).signedCount} of ${memberCount}`;
}

// ---------------------------------------------------------------------------
// Recipients
// ---------------------------------------------------------------------------

export function consentRecipients(
  track: Track,
  memberCount: number,
  answers: CAnswers,
  representativeEmail: string,
): string[] {
  const keys = keyQuestionIds(track);
  const list = [
    representativeEmail,
    ...Array.from({ length: memberCount }, (_, i) => answers[keys.memberEmail(i + 1)] ?? ""),
  ]
    .map((e) => String(e).trim().toLowerCase())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  return [...new Set(list)];
}

// ---------------------------------------------------------------------------
// Draft wording (to be approved by the organizers)
// ---------------------------------------------------------------------------
//
// These are only starting points. Staff load them into the editor with
// "Insert draft", edit, save and approve. Saved text always wins: changing a
// draft here never changes text an organizer already saved or approved, and
// every signed entry keeps a copy of the exact text that was signed.
//
// Not carried over from the 2026 Google Form, pending school approval for
// 2027: the liability release, medical costs and property damage clauses.

/** Event facts the drafts use. The dates follow the published Rules V2. */
export const CONSENT_EVENT = {
  name: "KMIDS Hackathon 2027",
  theme: "MedTech & Digital Health",
  finalDates: "21–22 March 2027",
  venue: "KMIDS, Lat Krabang, Bangkok",
} as const;

export const DRAFT_ROUND1 = `DRAFT: to be approved by the organizers.

## Participant consent: Round 1 (online qualifier)

${CONSENT_EVENT.name}: ${CONSENT_EVENT.theme}. Round 1 takes place online.

The parent or legal guardian of the student named below, and the student, confirm that:

- The student may take part in the ${CONSENT_EVENT.name} Round 1 online qualifier as a member of this team.
- The organizers may use the registration details the team gave to run the competition. This includes checking eligibility, contacting the team and keeping records, as described in the privacy notice.
- The team's Round 1 work (pitch video, pitch deck and Impact Brief) will be reviewed and scored by the competition judges.
- The student will follow the Rules & Information, including the rules on original work and AI use.

The guardian and the student each sign below.`;

export const DRAFT_ROUND2 = `DRAFT: to be approved by the organizers.

## Participant consent: Round 2 (on-site final)

${CONSENT_EVENT.name}: ${CONSENT_EVENT.theme}. The final takes place on ${CONSENT_EVENT.finalDates} at ${CONSENT_EVENT.venue}.

The parent or legal guardian of the student named below, and the student, confirm that:

- The student may attend the on-site final on both event days.
- The student will be supervised by the organizers while on site, and will follow staff instructions and the venue rules.
- The organizers may use the guardian contact details given on this form if they need to reach the guardian during the event.
- The team gives each member's emergency contact, and any dietary, allergy or accessibility needs, in the Finalist confirmation form. Staff only use these details to keep participants safe at the event.

Photos and video are not covered by this form. The organizers will ask for separate media permission.

The guardian and the student each sign below.`;
