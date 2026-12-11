import { z } from "zod";
import { keyQuestionIds, type CAnswers, type CompetitionSettings, type Track } from "@/lib/competition/schema";
import previousDrafts from "./consent-old-drafts.json";
import { ADULT_AGE } from "./consent-options";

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

const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^\+?[0-9][0-9 ()-]{6,24}$/, "Enter a phone number, for example +66 81 234 5678.");
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address.");

/** The guardian's details. Needed when the participant is under 20. */
export const consentEntrySchema = z.object({
  guardianName: z.string().trim().min(2, "Enter the guardian's full name.").max(200),
  relationship: z.string().trim().min(2, "Enter the guardian's relationship to the student.").max(80),
  guardianPhone: phone,
  guardianEmail: email,
  agreed: z.literal(true, { error: "Tick the box to confirm you have read and agree." }),
});
export type ConsentEntryInput = z.infer<typeof consentEntrySchema>;

export { ADULT_AGE, PICKUP_OPTIONS, type Pickup } from "./consent-options";

/** Extra details collected only on the Round 2 (on-site final) form. */
const round2Schema = z
  .object({
    emergencyName: z.string().trim().min(2, "Enter the emergency contact's name.").max(200),
    emergencyPhone: phone,
    pickup: z.enum(["guardian", "other", "alone"], { error: "Choose how the student goes home after each day." }),
    pickupName: z.string().trim().max(200),
    media: z.enum(["yes", "no"], { error: "Choose yes or no for photos and video." }),
    medical: z.string().trim().max(1000, "Keep the medical notes under 1,000 characters."),
    firstAid: z.literal(true, { error: "Tick the box to allow first aid and emergency help." }),
    conduct: z.literal(true, { error: "Tick the box to confirm the student will follow the rules and staff instructions." }),
  })
  .refine((v) => v.pickup !== "other" || v.pickupName.length >= 2, {
    message: "Enter the name of the adult who picks the student up.",
  });
export type Round2Details = Omit<z.infer<typeof round2Schema>, "firstAid" | "conduct">;

/** Whole years between a YYYY-MM-DD birth date and a YYYY-MM-DD day. */
export function ageOn(dateOfBirth: string, day: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m || !t) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  let age = Number(t[1]) - y;
  if (Number(t[2]) < mo || (Number(t[2]) === mo && Number(t[3]) < d)) age -= 1;
  return age;
}

/** Today's date in Bangkok, YYYY-MM-DD. */
export function bangkokDay(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

export type ValidConsentEntry = {
  dateOfBirth: string;
  adult: boolean;
  guardian: ConsentEntryInput | null;
  round2: Round2Details | null;
};

/**
 * Checks one member's entry. A participant who is 20 or older on the day of
 * signing may sign alone; anyone younger needs a parent or guardian. Round 2
 * also needs the on-site safety details.
 */
export function validateConsentEntry(
  part: ConsentPart,
  input: Record<string, unknown>,
  today: string,
): { ok: true; data: ValidConsentEntry } | { ok: false; error: string } {
  const dateOfBirth = String(input.dateOfBirth ?? "").trim();
  const age = ageOn(dateOfBirth, today);
  if (age === null) return { ok: false, error: "Enter the student's date of birth." };
  if (age < 10 || age > 30) return { ok: false, error: "Check the student's date of birth." };
  const adult = age >= ADULT_AGE;

  let guardian: ConsentEntryInput | null = null;
  if (!adult) {
    const parsed = consentEntrySchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
    guardian = parsed.data;
  } else if (input.agreed !== true) {
    return { ok: false, error: "Tick the box to confirm you have read and agree." };
  }

  let round2: Round2Details | null = null;
  if (part === 2) {
    const parsed = round2Schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
    const { firstAid: _firstAid, conduct: _conduct, ...details } = parsed.data;
    round2 = { ...details, pickupName: details.pickup === "other" ? details.pickupName : "" };
  }
  return { ok: true, data: { dateOfBirth, adult, guardian, round2 } };
}

export type StoredConsentEntry = {
  /** Empty when an adult participant signed alone. */
  guardianName: string;
  relationship: string;
  guardianPhone: string;
  guardianEmail: string;
  studentName: string;
  agreed: true;
  signedAt: string;
  /** Empty when an adult participant signed alone. */
  guardianSignatureId: string;
  studentSignatureId: string;
  /** The exact consent text shown when this entry was signed. Older entries have none. */
  signedText?: string;
  /** Added in the 2027 update. Older entries have none. */
  dateOfBirth?: string;
  /** 20 or older on the day of signing, so signed without a guardian. */
  adult?: boolean;
  /** Round 2 only: on-site safety details. */
  round2?: Round2Details;
};
export type ConsentPayload = { members?: Record<string, StoredConsentEntry> };

/** "2027-02-14" -> "14 February 2027". Anything else comes back as it is. */
export function formatDue(due: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due.trim());
  if (!m) return due;
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const month = months[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : due;
}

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
// Consent wording (approved by the organizers, 11 December 2026)
// ---------------------------------------------------------------------------
//
// Staff can load these into the editor with "Insert approved text". Saved text
// always wins: changing the wording here never changes text an organizer
// already saved, and every signed entry keeps a copy of the exact text that
// was signed.
//
// Not carried over from the 2026 Google Form, pending school approval: the
// liability release, medical costs and property damage clauses.

/** Event facts the wording uses. */
export const CONSENT_EVENT = {
  name: "KMIDS Hackathon 2027",
  theme: "MedTech & Digital Health",
  finalDates: "20–21 March 2027",
  venue: "KMIDS, Lat Krabang, Bangkok",
  registrationCloses: "17:00 Bangkok time on 14 February 2027",
} as const;

/** Default due dates: Round 1 before registration closes, Round 2 with the finalist confirmation. */
export const CONSENT_DUE_2027 = { round1: "2027-02-14", round2: "2027-03-17" } as const;

const WHO_SIGNS = `Participants under ${ADULT_AGE} sign together with a parent or legal guardian. Participants who are ${ADULT_AGE} or older on the day they sign may sign alone.`;

export const DRAFT_ROUND1 = `## Participant consent: Round 1 (online qualifier)

${CONSENT_EVENT.name}: ${CONSENT_EVENT.theme}. Round 1 is online only. The student takes part from home or school and does not come to KMIDS for this round.

Please sign this form before registration closes at ${CONSENT_EVENT.registrationCloses}.

By signing, the participant, and for a participant under ${ADULT_AGE} their parent or legal guardian, confirm that:

- The student may take part in the Round 1 online qualifier as a member of this team.
- The team will make a pitch video, a pitch deck and a one-page Impact Brief, and share them in one Google Drive folder through the portal by ${CONSENT_EVENT.registrationCloses}.
- The judges will review and score the team's Round 1 work online.
- The organizers may use the registration details the team gave to run the competition. This includes checking eligibility, contacting the team and keeping records, as described in the privacy notice.
- The student will follow the Rules & Information, including the rules on original work and AI use.
- Round 1 has no travel, no on-site activity and no event at KMIDS. If the team is selected for the final, a separate Round 2 form covers the on-site event.

${WHO_SIGNS}`;

export const DRAFT_ROUND2 = `## Participant consent: Round 2 (on-site final)

${CONSENT_EVENT.name}: ${CONSENT_EVENT.theme}. The final takes place in person on ${CONSENT_EVENT.finalDates} at ${CONSENT_EVENT.venue}.

Please sign this form by 17 March 2027, together with your team's Finalist confirmation.

By signing, the participant, and for a participant under ${ADULT_AGE} their parent or legal guardian, confirm the following.

### 1. Attendance

- The student may attend both event days: Project Development Day on Saturday 20 March 2027 and Presentation & Award Day on Sunday 21 March 2027.
- The student will arrive on time, wear school uniform and stay for the published schedule each day, unless staff agree otherwise.
- Only the registered team members take part. Substitutions are not allowed.

### 2. Travel and going home

- The family arranges the student's travel to and from KMIDS. The organizers do not provide transport.
- The going-home choice on this form tells staff how the student leaves at the end of each day. A student under ${ADULT_AGE} may only leave on their own if this form says so.

### 3. Supervision and conduct

- Staff supervise participants in the event areas during the published event hours.
- The student will follow staff instructions, the venue rules and the Rules & Information, and will treat other teams, staff and judges with respect.
- If the student breaks the rules or is unsafe, staff may contact the guardian or emergency contact, and the team may be disqualified.

### 4. Health and emergencies

- If the student is hurt or unwell, staff may give first aid and, if needed, call emergency services. Staff will contact the emergency contact on this form as soon as possible.
- Any medical, medication or allergy notes given on this form are seen only by event staff who need them to keep the student safe.
- Dietary needs and allergies for catering come from the Finalist confirmation form.

### 5. Photos and video

- The photo and video choice on this form decides whether the organizers may use photos and video that show the student in event recaps, on the KMIDS Hackathon website and on Instagram @kmidshack.

### 6. Personal information

- The organizers use the information on this form only to run the final safely, as described in the privacy notice.

${WHO_SIGNS}`;

/** Earlier default wording. A saved text that matches one of these was never edited by staff. */
export const PREVIOUS_DRAFTS: readonly string[] = previousDrafts;
