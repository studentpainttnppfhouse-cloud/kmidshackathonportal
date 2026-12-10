import type { Prisma, PrismaClient } from "@prisma/client";
import { SITE_SLUG, validateContent } from "../site/content";
import { parseCompetitionDefinition, settingsSchema, type Track } from "./schema";
import { hidePrizeAmounts } from "./prizes";
import { RULES_V2 } from "./rules-v2";
import { PRIVACY_DRAFT } from "./privacy-draft";
import wording from "./v2-wording.json";

const replacements = new Map(Object.entries(wording));

// Only replace text matching a previous default. Retain custom fields, images,
// ordering, links and organizer copy in both the editor and published version.
export function updateWording(raw: unknown): unknown {
  return JSON.parse(JSON.stringify(raw), (_, value) => {
    if (typeof value === "string") return replacements.get(value) ?? value;
    if (value?.type === "member_count") value.options = ["2", "3", "4"];
    if (value?.type === "document" && value.id === "I-C{n}-06") value.enabled = true;
    if (value?.type === "prizes" && Array.isArray(value.items)) {
      value.items.forEach((item: { value: string }) => {
        item.value = "TBA";
      });
    }
    return value;
  });
}

export function withV2Settings(track: Track, raw: unknown) {
  const s = settingsSchema.parse(raw);
  s.rulesContent = hidePrizeAmounts(s.rulesContent);
  if (s.v2Applied) return s;
  if (!s.rulesContent) s.rulesContent = RULES_V2;
  if (!s.rubricUrl) s.rubricUrl = "https://kmidshackportal.com/rules#rubric";
  if (!s.privacyContent && !s.privacyUrl) {
    s.privacyContent = PRIVACY_DRAFT;
    s.privacyPending = true;
  }
  if (track === "external" && !s.payeeName && !s.accountNumber && !s.bankName &&
      !s.promptPayId && !s.paymentQr && !s.paymentImages.length && !s.paymentInstructions) {
    s.bankName = "Siam Commercial Bank (SCB)";
    s.payeeName = "โรงเรียนสาธิตนานาชาติ สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง";
    s.accountNumber = "088-260770-1";
    s.paymentQr = "/kmids-scb-2027.jpg";
    s.paymentInstructions = "Pay **599 THB per external team** once. Scan the SCB QR or use the account below. Check the school’s name and amount in your banking app before confirming. If they differ, stop and contact support@kmidshackportal.com. Save the slip and submit it below.";
  }
  s.v2Applied = true;
  return settingsSchema.parse(s);
}

export async function upgradeV2(db: PrismaClient) {
  const rows = await db.competitionWorkflow.findMany({ where: { year: 2027, templateKey: "round1-2027" } });
  for (const row of rows) {
    const current = settingsSchema.safeParse(row.settings);
    if (!current.success) continue;
    if (current.data.v2Applied) {
      const rulesContent = hidePrizeAmounts(current.data.rulesContent);
      if (rulesContent !== current.data.rulesContent) {
        await db.competitionWorkflow.updateMany({
          where: { id: row.id, updatedAt: row.updatedAt },
          data: { settings: { ...(row.settings as Prisma.JsonObject), rulesContent } },
        });
      }
      continue;
    }
    const definition = parseCompetitionDefinition(updateWording(row.definition));
    if (!definition) continue;
    const settings = withV2Settings(definition.track, row.settings);
    const oldClose = row.closesAt?.toISOString();
    await db.competitionWorkflow.updateMany({
      where: { id: row.id, updatedAt: row.updatedAt },
      data: {
        definition, settings, version: { increment: 1 },
        closesAt: !oldClose || oldClose.startsWith("2027-02-14T16:59:")
          ? new Date("2027-02-14T17:00:00+07:00") : row.closesAt,
      },
    });
  }
  const page = await db.sitePage.findUnique({ where: { slug: SITE_SLUG } });
  if (!page) return;
  const changes: Partial<Record<"draft" | "published", Prisma.InputJsonValue>> = {};
  for (const key of ["draft", "published"] as const) {
    if (page[key] == null) continue;
    const next = updateWording(page[key]);
    if (JSON.stringify(next) === JSON.stringify(page[key])) continue;
    const checked = validateContent(next);
    if (checked.ok) changes[key] = checked.content;
  }
  if (Object.keys(changes).length) {
    await db.sitePage.updateMany({ where: { slug: SITE_SLUG, updatedAt: page.updatedAt }, data: changes });
  }
}
