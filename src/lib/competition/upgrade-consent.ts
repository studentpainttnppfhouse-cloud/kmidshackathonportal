import type { Prisma, PrismaClient } from "@prisma/client";
import { SITE_SLUG, validateContent } from "../site/content";
import { parseCompetitionDefinition, settingsSchema, type CompetitionSettings } from "./schema";
import { CONSENT_DUE_2027, DRAFT_ROUND1, DRAFT_ROUND2, PREVIOUS_DRAFTS } from "./consent";

/**
 * 2027 consent update for copy that is already saved in the database.
 *
 * The 2026 consent lived in a Google Form. In 2027 consent is signed inside the
 * portal: Round 1 once staff accept a team's registration and documents, Round
 * 2 only for finalists. Saved forms, the in-form rules pop-up and the homepage
 * still point at the old form, so this swaps the old default sentences for the
 * new ones on every boot. It only touches text that matches an old default (or
 * a link to the archived form), so organizer edits stay as they are. Running it
 * twice changes nothing the second time.
 */

/** The archived 2026 consent form: its short link and its Google Forms id. */
export const ARCHIVED_CONSENT_SHORT = "https://forms.gle/JJTrhBLV74cLZ9Y99";
export const ARCHIVED_CONSENT_FORM_ID = "1FAIpQLSeZvRHktcgnj4eScoDSMdepUV02m3ZjXuM68dUDnx6BHkBX4Q";

export const CONSENT_INTRO_SENTENCE =
  "After the organizers confirm your registration, each member signs the consent form in the portal, with a parent or guardian if they are under 20. We email the link to every member.";
/** Earlier versions of the sentence: before adults could sign alone, and with an age of 18. */
const AGE_18_INTRO_SENTENCE =
  "After the organizers confirm your registration, each member signs the consent form in the portal, with a parent or guardian if they are under 18. We email the link to every member.";
/** The sentence from the first 2027 update, before adults could sign alone. */
const FIRST_INTRO_SENTENCE =
  "After the organizers confirm your registration, each member and their parent or guardian sign the consent form in the portal. We email the link to every member.";

/**
 * The final moved to 20–21 March 2027 (organizer decision, 11 December 2026).
 * Each pair is an exact piece of earlier default copy and its replacement. No
 * replacement contains its own pattern, so running these twice is harmless.
 */
export const DATE_FIXES: readonly [string, string][] = [
  ["21 – 22 March 2027", "20 – 21 March 2027"],
  ["21-22 March 2027", "20-21 March 2027"],
  ["21–22 March 2027", "20–21 March 2027"],
  ["21 to 22 March 2027", "20 to 21 March 2027"],
  ["21 to 22 Mar 2027", "20 to 21 Mar 2027"],
  ["21–22 Mar 2027", "20–21 Mar 2027"],
  ["both 21 and 22 March 2027", "both 20 and 21 March 2027"],
  ["17:00 on 21 March 2027", "17:00 on Saturday 20 March 2027"],
  ["**21 March 2027: Project Development Day", "**20 March 2027: Project Development Day"],
  ["**22 March 2027: Presentation & Award Day", "**21 March 2027: Presentation & Award Day"],
  ["by 5:00 PM on March 21 2027", "by 5:00 PM on March 20 2027"],
  ["1.2.2.1 21st March", "1.2.2.1 20th March"],
  ["1.2.2.2 22nd March", "1.2.2.2 21st March"],
  [
    "Develop your project on 21 March. Pitch and attend the awards on 22 March.",
    "Develop your project on 20 March. Pitch and attend the awards on 21 March.",
  ],
  ["On 21 March, develop your project at KMIDS", "On 20 March, develop your project at KMIDS"],
  ["On 22 March, pitch for five minutes", "On 21 March, pitch for five minutes"],
];

const ALWAYS: readonly [string, string][] = [
  ...DATE_FIXES,
  [FIRST_INTRO_SENTENCE, CONSENT_INTRO_SENTENCE],
  [AGE_18_INTRO_SENTENCE, CONSENT_INTRO_SENTENCE],
];
export const CONSENT_SECTION_INTRO =
  "Consent forms open after the organizers confirm your registration and documents. We email a link to every member, and you can also sign from My application. Teams selected for the final sign a second consent form for the on-site event.";
export const ONE_SCHOOL_CONFIRM =
  "We meet the one-school rule or have an exception, and our school has no more than three competing teams.";
export const CONSENT_RULE =
  "1.5.1. Consent is signed in the portal. Round 1 consent opens after the organizers confirm a team's registration and documents. Round 2 consent opens only for teams selected for the final. The link is emailed to every registered member, and teams can also sign from My application.";

const EXACT = new Map<string, string>([
  [
    `Each participant must [complete the consent form](${ARCHIVED_CONSENT_SHORT}). The representative confirms below for the team.`,
    CONSENT_SECTION_INTRO,
  ],
  [
    "Each member has completed the participant consent form. We meet the one-school rule or have an exception, and our school has no more than three competing teams.",
    ONE_SCHOOL_CONFIRM,
  ],
]);

const PIECES: [string, string][] = [
  [`Each member must [complete the consent form](${ARCHIVED_CONSENT_SHORT}).`, CONSENT_INTRO_SENTENCE],
  [`Each member must [complete the consent form](${ARCHIVED_CONSENT_SHORT}) and upload ID.`, `${CONSENT_INTRO_SENTENCE} Each member also uploads ID.`],
  [
    `Each member must [complete the consent form](${ARCHIVED_CONSENT_SHORT}) and upload one student ID card, national ID card or passport.`,
    `Each member uploads one student ID card, national ID card or passport. ${CONSENT_INTRO_SENTENCE}`,
  ],
  [`1.4.1. [Open the participant consent form](${ARCHIVED_CONSENT_SHORT})`, CONSENT_RULE],
];

const ARCHIVED_LINK = new RegExp(
  String.raw`\[([^\]]*)\]\((?:https?://forms\.gle/JJTrhBLV74cLZ9Y99|https?://docs\.google\.com/forms/d/e/${ARCHIVED_CONSENT_FORM_ID}[^)\s]*)\)`,
  "g",
);
const ARCHIVED_BARE = new RegExp(
  String.raw`https?://forms\.gle/JJTrhBLV74cLZ9Y99|https?://docs\.google\.com/forms/d/e/${ARCHIVED_CONSENT_FORM_ID}[^\s)]*`,
  "g",
);

/** New copy for one string. Unrelated text comes back unchanged. */
export function updateConsentText(value: string): string {
  const exact = EXACT.get(value);
  if (exact !== undefined) return exact;
  let out = value;
  for (const [from, to] of ALWAYS) if (out.includes(from)) out = out.split(from).join(to);
  if (!out.includes("JJTrhBLV74cLZ9Y99") && !out.includes(ARCHIVED_CONSENT_FORM_ID)) return out;
  // Longest first, so "... and upload ID." wins over the shorter sentence.
  for (const [from, to] of [...PIECES].sort((a, b) => b[0].length - a[0].length)) out = out.split(from).join(to);
  // Anything else that still links to the archived form keeps its words and
  // loses the link.
  out = out.replace(ARCHIVED_LINK, "$1 (signed in the portal once your registration is confirmed)");
  return out.replace(ARCHIVED_BARE, "the portal");
}

/**
 * Once per 2027 form: put in the approved consent wording where staff left the
 * text empty or untouched, fill empty due dates (Round 1 before registration
 * closes, Round 2 with the finalist confirmation), and mark the wording
 * approved. Text an organizer wrote themselves is kept, and then approval is
 * left to them. After the first run it only refreshes wording that still
 * matches an earlier default, so an organizer can still edit or withdraw
 * approval.
 */
export function approve2027<T extends CompetitionSettings>(settings: T, year: number): T {
  if (year !== 2027) return settings;
  const isOldDefault = (text: string) => text.trim() !== "" && PREVIOUS_DRAFTS.includes(text.trim());
  if (settings.consent2027Applied) {
    // Already approved once: only move wording staff never edited to the
    // current approved version (for example when the signing age changed).
    // Approval, due dates and empty or staff-written text stay as they are.
    return {
      ...settings,
      consentRound1Text: isOldDefault(settings.consentRound1Text) ? DRAFT_ROUND1 : settings.consentRound1Text,
      consentRound2Text: isOldDefault(settings.consentRound2Text) ? DRAFT_ROUND2 : settings.consentRound2Text,
    };
  }
  const untouched = (text: string) => text.trim() === "" || PREVIOUS_DRAFTS.includes(text.trim());
  const r1 = untouched(settings.consentRound1Text) ? DRAFT_ROUND1 : settings.consentRound1Text;
  const r2 = untouched(settings.consentRound2Text) ? DRAFT_ROUND2 : settings.consentRound2Text;
  return {
    ...settings,
    consentRound1Text: r1,
    consentRound2Text: r2,
    consentRound1Due: settings.consentRound1Due || CONSENT_DUE_2027.round1,
    consentRound2Due: settings.consentRound2Due || CONSENT_DUE_2027.round2,
    consentApproved: settings.consentApproved || (r1 === DRAFT_ROUND1 && r2 === DRAFT_ROUND2),
    consent2027Applied: true,
  };
}

/** Applies updateConsentText to every string in a JSON value. */
export function updateConsentCopy<T>(raw: T): T {
  return JSON.parse(JSON.stringify(raw), (_, value) => (typeof value === "string" ? updateConsentText(value) : value));
}

export async function applyConsent2027(db: PrismaClient): Promise<number> {
  let updated = 0;
  const rows = await db.competitionWorkflow.findMany({ select: { id: true, year: true, definition: true, settings: true, updatedAt: true } });
  for (const row of rows) {
    const definition = parseCompetitionDefinition(updateConsentCopy(row.definition));
    const parsedSettings = settingsSchema.safeParse(row.settings);
    if (!definition || !parsedSettings.success) continue;
    const settings = parsedSettings.data;
    // The consent wording an organizer saved is theirs: leave it alone.
    const { consentRound1Text, consentRound2Text, ...rest } = settings;
    const nextSettings = approve2027({ ...updateConsentCopy(rest), consentRound1Text, consentRound2Text }, row.year);
    const sameDefinition = JSON.stringify(definition) === JSON.stringify(parseCompetitionDefinition(row.definition));
    const sameSettings = JSON.stringify(nextSettings) === JSON.stringify(settings);
    if (sameDefinition && sameSettings) continue;
    const changed = await db.competitionWorkflow.updateMany({
      where: { id: row.id, updatedAt: row.updatedAt },
      data: {
        ...(sameDefinition ? {} : { definition: definition as unknown as Prisma.InputJsonValue }),
        ...(sameSettings ? {} : { settings: settingsSchema.parse(nextSettings) as unknown as Prisma.InputJsonValue }),
      },
    });
    updated += changed.count;
  }

  const page = await db.sitePage.findUnique({ where: { slug: SITE_SLUG } });
  if (page) {
    const changes: Partial<Record<"draft" | "published", Prisma.InputJsonValue>> = {};
    for (const key of ["draft", "published"] as const) {
      if (page[key] == null) continue;
      const next = updateConsentCopy(page[key]);
      if (JSON.stringify(next) === JSON.stringify(page[key])) continue;
      const checked = validateContent(next);
      if (checked.ok) changes[key] = checked.content as unknown as Prisma.InputJsonValue;
    }
    if (Object.keys(changes).length) {
      const done = await db.sitePage.updateMany({ where: { slug: SITE_SLUG, updatedAt: page.updatedAt }, data: changes });
      updated += done.count;
    }
  }
  return updated;
}
