import { withV2Settings } from "./upgrade-v2";
import type { PrismaClient } from "@prisma/client";
import { TRACKS, parseCompetitionDefinition, parseSettings, type CompetitionDefinition, type CompetitionSettings, type Track } from "./schema";
import { TEMPLATE_KEY, TEMPLATE_YEAR, buildTemplate } from "./templates";

/**
 * Puts the two 2027 competition forms on the Forms page, as private drafts.
 *
 * Safe to run on every boot. Each installed copy carries an `installKey`
 * (year, track, template), so a second run finds it and does nothing: it never
 * overwrites an edited form, never reopens a closed one and never touches a
 * registration. Deleting the installed copy is the only way to get a fresh one.
 *
 * No `server-only` import here: `scripts/db-bootstrap.ts` runs this outside
 * Next.js with its own Prisma client.
 */
export function installKeyFor(track: Track): string {
  return `${TEMPLATE_YEAR}:${track}:${TEMPLATE_KEY}`;
}

export async function installCompetitionTemplates(
  db: PrismaClient,
  ownerId?: string,
): Promise<{ created: Track[]; ownerFound: boolean }> {
  const owner = ownerId
    ? { id: ownerId }
    : await db.user.findFirst({
        where: { tier: "T4_OWNER", deletedAt: null },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
  if (!owner) return { created: [], ownerFound: false };

  const created: Track[] = [];
  for (const track of TRACKS) {
    const installKey = installKeyFor(track);
    const existing = await db.competitionWorkflow.findUnique({ where: { installKey }, select: { id: true } });
    if (existing) continue;

    const definition = buildTemplate(track);
    const slug = await freeSlug(db, `hackathon-2027-${track}-registration`);

    try {
      await db.$transaction(async (tx) => {
        const form = await tx.form.create({
          data: {
            title: definition.title,
            description:
              track === "internal"
                ? "Round 1 registration and submission for KMIDS-only teams. Draft until the owner publishes it."
                : "Round 1 registration, payment and submission for teams outside KMIDS. Draft until the owner publishes it.",
            // "internal" here means built in the portal, not the KMIDS track.
            type: "internal",
            slug,
            ownerId: owner.id,
            departmentId: null,
            isOpen: false,
            year: TEMPLATE_YEAR,
            schema: undefined,
          },
          select: { id: true },
        });
        await tx.competitionWorkflow.create({
          data: {
            formId: form.id,
            year: TEMPLATE_YEAR,
            track,
            templateKey: TEMPLATE_KEY,
            installKey,
            status: "draft",
            settings: withV2Settings(track, {}),
            definition,
            version: 1,
          },
        });
      });
      created.push(track);
    } catch (error) {
      // Two boots racing: the other one won the unique installKey. Fine.
      const code = (error as { code?: string }).code;
      if (code !== "P2002") throw error;
    }
  }

  return { created, ownerFound: true };
}

// ---------------------------------------------------------------------------
// The organizers' agreed defaults
// ---------------------------------------------------------------------------

/** 11 December 2026, 09:09:00 Bangkok (UTC+7, no daylight saving). */
export const AGREED_OPENS_AT = new Date("2026-12-11T09:09:00+07:00");
/** 14 February 2027, 17:00:00 Bangkok. */
export const AGREED_CLOSES_AT = new Date("2027-02-14T17:00:00+07:00");
export const AGREED_CAPACITY = "150";
export const AGREED_CAPACITY_NOTE = "External teams only. Rejected or withdrawn teams free their place.";
export const AGREED_REFUND_POLICY = [
  "The Round 1 registration fee of 599 THB is **non-refundable**, and registrations **cannot be withdrawn**.",
  "",
  "- Once a team has registered and paid, the fee is not returned for any reason, including a team deciding not to take part.",
  "- A registered team cannot withdraw its registration or transfer it to another team.",
  "- Paying the fee does not guarantee a place in the finals.",
  "- If the organizers cancel the event entirely, they will contact teams directly.",
].join("\n");

export type AgreedTiming = { opensAt: Date | null; closesAt: Date | null };

/**
 * The agreed defaults applied to one workflow's settings and times. Pure.
 *
 * Fills only what is empty, never overwrites a value someone set, and does
 * nothing at all once `defaultsApplied` is true. It never publishes.
 */
export function mergeAgreedDefaults(
  track: Track,
  settings: CompetitionSettings,
  timing: AgreedTiming,
): { settings: CompetitionSettings; opensAt: Date | null; closesAt: Date | null; changed: boolean } {
  if (settings.defaultsApplied) {
    return { settings, opensAt: timing.opensAt, closesAt: timing.closesAt, changed: false };
  }
  const next: CompetitionSettings = { ...settings, closeTimeConfirmed: true, defaultsApplied: true };
  if (track === "internal") {
    next.internalDeadlineConfirmed = true;
  } else {
    if (next.capacity === "") next.capacity = AGREED_CAPACITY;
    next.capacityDecided = true;
    if (next.capacityNote === "") next.capacityNote = AGREED_CAPACITY_NOTE;
    if (next.refundPolicy === "") next.refundPolicy = AGREED_REFUND_POLICY;
  }
  return {
    settings: next,
    opensAt: timing.opensAt ?? AGREED_OPENS_AT,
    closesAt: timing.closesAt ?? AGREED_CLOSES_AT,
    changed: true,
  };
}

/**
 * Fills in the organizers' decisions once per installed form. Safe on every
 * boot: a form that already has `defaultsApplied` is skipped, so a later edit
 * (even clearing a field) is never put back.
 */
export async function applyAgreedDefaults(db: PrismaClient): Promise<{ updated: Track[] }> {
  const rows = await db.competitionWorkflow.findMany({
    where: { installKey: { not: null } },
    select: { id: true, track: true, settings: true, opensAt: true, closesAt: true },
  });
  const updated: Track[] = [];
  for (const row of rows) {
    const track: Track = row.track === "external" ? "external" : "internal";
    const merged = mergeAgreedDefaults(track, parseSettings(row.settings), {
      opensAt: row.opensAt,
      closesAt: row.closesAt,
    });
    if (!merged.changed) continue;
    await db.competitionWorkflow.update({
      where: { id: row.id },
      data: { settings: merged.settings, opensAt: merged.opensAt, closesAt: merged.closesAt },
    });
    updated.push(track);
  }
  return { updated };
}

/** Wording that offered Thai as a Round 1 language, and its English-only form. */
const LANGUAGE_REWRITES: [RegExp, string][] = [
  [/Your Round 1 work may be in English or Thai\./g, "Your Round 1 work must be in English."],
  [/Your work may be in English or Thai\./g, "All work must be in English."],
  [/Round 1 work may be in English or Thai\./g, "Round 1 work must be in English."],
  [
    /We understand that Round 1 may be in English or Thai,? (while|and) the (on-site )?final is conducted in English with the same/g,
    "We understand that the whole competition, Round 1 and the final, is conducted in English only, with the same",
  ],
];

/**
 * The competition is English only. Pure: rewrites the old "English or Thai"
 * wording and drops the Round 1 language question (its only purpose was to
 * choose between the two). Earlier answers keep what they recorded.
 */
export function englishOnly(definition: CompetitionDefinition): { definition: CompetitionDefinition; changed: boolean } {
  let json = JSON.stringify(definition);
  const before = json;
  for (const [pattern, replacement] of LANGUAGE_REWRITES) {
    json = json.replace(pattern, (_m) => JSON.stringify(replacement).slice(1, -1));
  }
  const next = JSON.parse(json) as CompetitionDefinition;
  let dropped = false;
  for (const section of next.f.sections) {
    const keep = section.questions.filter(
      (q) => !(q.type === "radio" && (q.options ?? []).includes("Thai") && /language/i.test(q.label)),
    );
    if (keep.length !== section.questions.length) dropped = true;
    section.questions = keep;
  }
  return { definition: next, changed: dropped || json !== before };
}

/** Applies `englishOnly` to every stored competition form. Idempotent. */
export async function applyEnglishOnly(db: PrismaClient): Promise<number> {
  const rows = await db.competitionWorkflow.findMany({ select: { id: true, definition: true } });
  let updated = 0;
  for (const row of rows) {
    const parsed = parseCompetitionDefinition(row.definition);
    if (!parsed) continue;
    const result = englishOnly(parsed);
    if (!result.changed) continue;
    await db.competitionWorkflow.update({ where: { id: row.id }, data: { definition: result.definition } });
    updated += 1;
  }
  return updated;
}

async function freeSlug(db: PrismaClient, base: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const clash = await db.form.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!clash) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}
