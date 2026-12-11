"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireViewer } from "@/lib/authorize";
import { canCompetition } from "@/lib/policy";
import { clientIp, looksAutomated } from "@/lib/request";
import { RULES, rateLimit, rateLimitShared, retryMessage } from "@/lib/rate-limit";
import { keyQuestionIds, parseSettings, settingsSchema, type CAnswers } from "@/lib/competition/schema";
import { bangkokTimestamp, loadWorkflow, storeTeamFile, teamByToken } from "@/lib/competition/server";
import { teamForApplication } from "@/lib/applicant/workflow";
import {
  CONSENT_STAGE,
  bangkokDay,
  consentPartState,
  validateConsentEntry,
  parsePart,
  parseSignatureDataUrl,
  type ConsentPayload,
  type StoredConsentEntry,
} from "@/lib/competition/consent";

/**
 * Signing the consent forms (public, through the team's secret link) and the
 * organizers' consent settings (staff).
 *
 * Two members may sign at the same moment, so the write goes through a
 * transaction that first locks the part's row (SELECT ... FOR UPDATE) and then
 * re-reads it. One member's entry can never overwrite another's.
 */

export type ConsentState = { error?: string; ok?: string };

const SIGN_RULE = { limit: 20, windowMs: 10 * 60 * 1000, blockMs: 15 * 60 * 1000 };

class Refused extends Error {}

function isUniqueClash(error: unknown): boolean {
  return (error as { code?: string })?.code === "P2002";
}

export async function signConsent(_prev: ConsentState, formData: FormData): Promise<ConsentState> {
  const ip = await clientIp();
  const limit = await rateLimitShared(`competition-consent:${ip}`, SIGN_RULE);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  if (looksAutomated(formData)) return { error: "That did not go through. Please reload the page and try again." };

  const formId = String(formData.get("formId") ?? "");
  const token = String(formData.get("token") ?? "");
  const part = parsePart(formData.get("part"));
  const n = Number(formData.get("member"));
  if (!part) return { error: "This form is not available." };

  const loaded = await loadWorkflow(formId);
  // "app:<id>" signs from the applicant portal; the signed-in account must own
  // that application. Anything else is a team's secret link.
  const team = token.startsWith("app:") ? await teamForApplication(token.slice(4)) : await teamByToken(token);
  if (!loaded || !team || team.workflowId !== loaded.workflow.id) {
    return { error: "This link is not valid any more. Use the newest link sent to your team." };
  }
  if (loaded.workflow.status !== "published") return { error: "This form is not available." };

  const state = consentPartState(part, loaded.settings, team);
  if (!state.open) return { error: state.reason };
  if (!Number.isInteger(n) || n < 1 || n > team.memberCount) return { error: "That member is not on this team." };

  const stage = CONSENT_STAGE[part];
  const existing = team.submissions.find((s) => s.stage === stage);
  if ((existing?.payload as ConsentPayload | undefined)?.members?.[String(n)]) {
    return { error: "This member has already signed." };
  }

  const text = (key: string) => String(formData.get(key) ?? "");
  const checked = validateConsentEntry(
    part,
    {
      dateOfBirth: text("dateOfBirth"),
      guardianName: text("guardianName"),
      relationship: text("relationship"),
      guardianPhone: text("guardianPhone"),
      guardianEmail: text("guardianEmail"),
      agreed: formData.get("agreed") === "on",
      emergencyName: text("emergencyName"),
      emergencyPhone: text("emergencyPhone"),
      pickup: text("pickup"),
      pickupName: text("pickupName"),
      media: text("media"),
      medical: text("medical"),
      firstAid: formData.get("firstAid") === "on",
      conduct: formData.get("conduct") === "on",
    },
    bangkokDay(),
  );
  if (!checked.ok) return { error: checked.error };
  const { adult, guardian } = checked.data;

  // A participant who is 18 or older signs alone: no guardian signature.
  const guardianSig = adult ? null : parseSignatureDataUrl(String(formData.get("guardianSignature") ?? ""));
  if (guardianSig && !guardianSig.ok) return { error: `Guardian signature: ${guardianSig.error}` };
  const studentSig = parseSignatureDataUrl(String(formData.get("studentSignature") ?? ""));
  if (!studentSig.ok) return { error: `Student signature: ${studentSig.error}` };

  const answers = ((team.registration as { answers?: CAnswers }).answers ?? {}) as CAnswers;
  const studentName = answers[keyQuestionIds(loaded.workflow.track).memberName(n)] ?? `Member ${n}`;

  // Store the signatures first; they belong to nothing until the entry is written.
  const ownerId = loaded.form.ownerId;
  const stored: string[] = [];
  let entry: StoredConsentEntry;
  try {
    let guardianId = "";
    if (guardianSig?.ok) {
      guardianId = await storeTeamFile(
        new File([guardianSig.bytes as BlobPart], `signature-guardian-member${n}-round${part}.png`, { type: "image/png" }),
        "competition_identity",
        team.id,
        ownerId,
      );
      stored.push(guardianId);
    }
    const studentId = await storeTeamFile(
      new File([studentSig.bytes as BlobPart], `signature-student-member${n}-round${part}.png`, { type: "image/png" }),
      "competition_identity",
      team.id,
      ownerId,
    );
    stored.push(studentId);
    entry = {
      guardianName: guardian?.guardianName ?? "",
      relationship: guardian?.relationship ?? "",
      guardianPhone: guardian?.guardianPhone ?? "",
      guardianEmail: guardian?.guardianEmail ?? "",
      studentName,
      agreed: true,
      signedAt: new Date().toISOString(),
      guardianSignatureId: guardianId,
      studentSignatureId: studentId,
      signedText: part === 1 ? loaded.settings.consentRound1Text : loaded.settings.consentRound2Text,
      dateOfBirth: checked.data.dateOfBirth,
      adult,
      ...(checked.data.round2 ? { round2: checked.data.round2 } : {}),
    };
  } catch (error) {
    await softDelete(stored);
    throw error;
  }

  try {
    await db.$transaction(async (tx) => {
      try {
        await tx.competitionSubmission.create({
          data: { teamId: team.id, stage, status: "partial", payload: { members: {} }, schemaVersion: loaded.workflow.version },
        });
      } catch (error) {
        if (!isUniqueClash(error)) throw error;
      }
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM competition_submissions WHERE teamId = ${team.id} AND stage = ${stage} FOR UPDATE`;
      if (locked.length === 0) throw new Refused("We could not save that just now. Please try again.");
      const row = await tx.competitionSubmission.findUnique({ where: { id: locked[0].id } });
      const members = { ...((row?.payload as ConsentPayload | undefined)?.members ?? {}) };
      if (members[String(n)]) throw new Refused("This member has already signed.");
      members[String(n)] = entry;
      const all = Array.from({ length: team.memberCount }, (_, i) => Boolean(members[String(i + 1)])).every(Boolean);
      await tx.competitionSubmission.update({
        where: { id: locked[0].id },
        data: {
          payload: { members } as unknown as Prisma.InputJsonValue,
          status: all ? "final" : "partial",
          finalizedAt: all ? new Date() : null,
        },
      });
    });
  } catch (error) {
    await softDelete(stored);
    if (error instanceof Refused) return { error: error.message };
    throw error;
  }

  await audit(null, "competition.consent.signed", {
    type: "form",
    id: loaded.form.id,
    detail: `${team.teamCode} round ${part} consent signed for member ${n} from ${ip}`,
  });
  // No revalidatePath here: it would make Next re-render this public page
  // under the person who is signing. Staff pages always render fresh.
  return { ok: `Signed on ${bangkokTimestamp(new Date(entry.signedAt))}.` };
}

async function softDelete(ids: string[]) {
  if (ids.length === 0) return;
  await db.attachment.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date() } });
}

// ---------------------------------------------------------------------------
// Staff: consent settings
// ---------------------------------------------------------------------------

const DATE = /^(\d{4}-\d{2}-\d{2})?$/;

export async function saveConsentSettings(_prev: ConsentState, formData: FormData): Promise<ConsentState> {
  const viewer = await requireViewer();
  if (!canCompetition(viewer, "edit")) {
    await audit(viewer.id, "competition.denied", { type: "competition", detail: "Tried to edit consent settings without permission" });
    return { error: "You do not have permission to do that." };
  }
  const limit = rateLimit(`write:${viewer.id}`, RULES.write);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  const formId = String(formData.get("formId") ?? "");
  const loaded = await loadWorkflow(formId);
  if (!loaded) return { error: "That form no longer exists." };

  const text = (key: string) => String(formData.get(key) ?? "");
  const due1 = text("consentRound1Due").trim();
  const due2 = text("consentRound2Due").trim();
  if (!DATE.test(due1) || !DATE.test(due2)) return { error: "Due dates must be real dates." };

  const row = await db.competitionWorkflow.findUnique({ where: { id: loaded.workflow.id }, select: { settings: true } });
  const current = parseSettings(row?.settings);
  const parsed = settingsSchema.safeParse({
    ...current,
    consentRound1Text: text("consentRound1Text"),
    consentRound2Text: text("consentRound2Text"),
    consentRound1Due: due1,
    consentRound2Due: due2,
    consentApproved: formData.get("consentApproved") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Those settings are not valid." };

  await db.competitionWorkflow.update({ where: { id: loaded.workflow.id }, data: { settings: parsed.data } });
  await audit(viewer.id, "competition.consent.settings", {
    type: "form",
    id: formId,
    detail: `Saved consent settings for "${loaded.form.title}" (approved: ${parsed.data.consentApproved ? "yes" : "no"})`,
  });
  revalidatePath(`/forms/${formId}`);
  return { ok: "Consent settings saved." };
}
