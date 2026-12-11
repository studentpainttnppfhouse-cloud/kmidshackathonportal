import "server-only";

import { emailLink, type RegisterState } from "@/lib/competition/public-mail";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { clientIp, looksAutomated, appOrigin } from "@/lib/request";
import { rateLimitShared, retryMessage } from "@/lib/rate-limit";
import { MAX_UPLOAD_BYTES } from "@/lib/attachments";
import {
  capacityOf,
  keyQuestionIds,
  validateQuestions,
} from "@/lib/competition/schema";
import {
  availability,
  bangkokTimestamp,
  continuationPath,
  fillReceipt,
  hashToken,
  loadPublicWorkflow,
  newContinuationToken,
  storeTeamFile,
} from "@/lib/competition/server";
import { teamCode } from "@/lib/competition/schema";
import { after } from "next/server";
import { runSlipCheck } from "@/lib/competition/slip-check";

const PUBLIC_RULE = { limit: 10, windowMs: 10 * 60 * 1000, blockMs: 15 * 60 * 1000 };

function idempotencyKeyFrom(formData: FormData): string | null {
  const key = String(formData.get("idempotencyKey") ?? "");
  return /^[A-Za-z0-9-]{16,64}$/.test(key) ? key : null;
}

function isUniqueClash(error: unknown): boolean {
  return (error as { code?: string })?.code === "P2002";
}

/** Thrown inside the registration transaction to roll it back when the cap is reached. */
class RegistrationFull extends Error {}

const fullMessage = (cap: number) => `Registration is full. All ${cap} places have been taken.`;

/** Teams that hold a place: everyone except rejected and withdrawn. */
async function placesTaken(workflowId: string): Promise<number> {
  return db.competitionTeam.count({
    where: { workflowId, registrationStatus: { notIn: ["rejected", "withdrawn"] } },
  });
}

/** Files stored for a registration that did not go through belong to nothing. */
async function discardTeamFiles(teamId: string): Promise<void> {
  const rows = await db.attachment.findMany({
    where: { parentId: teamId, parentType: { in: ["competition_identity", "competition_team"] }, deletedAt: null },
    select: { id: true },
  });
  if (rows.length === 0) return;
  const ids = rows.map((row) => row.id);
  await db.attachment.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date() } });
  await db.attachmentChunk.deleteMany({ where: { attachmentId: { in: ids } } });
}

function fileFromForm(formData: FormData, name: string): File | null {
  const value = formData.get(name);
  return value && typeof value === "object" && "size" in value && (value as File).size > 0 ? (value as File) : null;
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

export async function registerCompetitionTeam(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const formId = String(formData.get("formId") ?? "");
  const ip = await clientIp();

  const limit = await rateLimitShared(`competition-register:${ip}`, PUBLIC_RULE);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  if (looksAutomated(formData)) {
    await audit(null, "competition.register.rejected", { type: "form", id: formId || undefined, detail: `Looked automated, from ${ip}` });
    return { error: "That did not go through. Please reload the page and try again." };
  }

  const loaded = await loadPublicWorkflow(formId);
  if (!loaded) return { error: "This registration form is not available." };
  const { form, workflow, definition } = loaded;

  const state = availability(workflow);
  if (state !== "open") {
    return {
      error:
        state === "closed"
          ? "Registration has closed."
          : state === "not_yet_open"
            ? "Registration is not open yet."
            : "This registration form is not available.",
    };
  }

  const idempotencyKey = idempotencyKeyFrom(formData);
  if (!idempotencyKey) return { error: "Please reload the page and try again." };

  // A retry of a registration that already went through: same team, same ID.
  // The secret link is rotated, because the first response (the only place
  // the old one was shown) evidently never reached the person.
  const repeat = await db.competitionTeam.findUnique({ where: { idempotencyKey } });
  if (repeat) {
    if (repeat.workflowId !== workflow.id) return { error: "Please reload the page and try again." };
    return finishRegistration(repeat, form.id, definition.receipt, false);
  }

  const validated = validateQuestions(definition.sections, formData, { members: null, maxBytes: MAX_UPLOAD_BYTES });
  if (!validated.ok) return { error: validated.error, field: validated.field };

  const keys = keyQuestionIds(workflow.track);
  const teamName = validated.answers[keys.teamName] ?? "";
  const representativeEmail = (validated.answers[keys.representativeEmail] ?? "").toLowerCase();
  if (!teamName || !representativeEmail) return { error: "Team name and Member 1's email are required." };

  // First come, first served: the external track has a strict cap. This early
  // look saves storing files for a registration that cannot succeed; the
  // check inside the transaction below is the one that cannot be raced.
  const cap = workflow.track === "external" ? capacityOf(loaded.settings) : null;
  if (cap !== null && (await placesTaken(workflow.id)) >= cap) return { error: fullMessage(cap) };

  // The id is chosen here so files can be stored against it before the row
  // exists. If the transaction then fails, those files belong to nothing and
  // no permission check will ever hand them out.
  const teamId = `ct${randomBytes(12).toString("hex")}`;
  const fileIds: Record<string, string> = {};
  for (const question of validated.shown) {
    const file = validated.files[question.id] ? fileFromForm(formData, `c_${question.id}`) : null;
    if (!file) continue;
    const parentType = question.type === "document" ? "competition_identity" : "competition_team";
    fileIds[question.id] = await storeTeamFile(file, parentType, teamId, form.ownerId);
  }

  const token = newContinuationToken();
  const registration = {
    answers: validated.answers,
    files: fileIds,
    shown: validated.shown.map((q) => q.id),
    flags: validated.flags,
  };

  let created;
  for (let attempt = 0; attempt < 4 && !created; attempt += 1) {
    try {
      created = await db.$transaction(async (tx) => {
        await tx.competitionCounter.upsert({
          where: { year_track: { year: workflow.year, track: workflow.track } },
          create: { year: workflow.year, track: workflow.track, next: 0 },
          update: {},
        });
        // One UPDATE … SET next = next + 1: two registrations at the same
        // moment can never read the same number.
        const counter = await tx.competitionCounter.update({
          where: { year_track: { year: workflow.year, track: workflow.track } },
          data: { next: { increment: 1 } },
        });
        const seq = counter.next;
        if (cap !== null) {
          // The UPDATE above holds the counter row, so registrations run one
          // at a time. A locking read sees the latest committed rows, not this
          // transaction's start snapshot (TiDB pessimistic transactions).
          const rows = await tx.$queryRaw<{ n: bigint | number }[]>`SELECT COUNT(*) AS n FROM competition_teams WHERE workflowId = ${workflow.id} AND registrationStatus NOT IN ('rejected','withdrawn') FOR UPDATE`;
          if (Number(rows[0]?.n ?? 0) >= cap) throw new RegistrationFull();
        }
        return tx.competitionTeam.create({
          data: {
            id: teamId,
            workflowId: workflow.id,
            year: workflow.year,
            track: workflow.track,
            seq,
            teamCode: teamCode(workflow.track, seq),
            teamName,
            memberCount: validated.memberCount,
            representativeEmail,
            registration,
            schemaVersion: workflow.version,
            idempotencyKey,
            continuationHash: hashToken(token),
            paymentStatus: workflow.track === "internal" ? "not_required" : "pending",
            paymentFlag: validated.flags.length ? validated.flags.join("; ").slice(0, 300) : null,
          },
        });
      });
    } catch (error) {
      if (error instanceof RegistrationFull && cap !== null) {
        await discardTeamFiles(teamId);
        await audit(null, "competition.register.full", {
          type: "form",
          id: form.id,
          detail: `Turned away "${teamName}" from ${ip}: all ${cap} places are taken`,
        });
        return { error: fullMessage(cap) };
      }
      if (!isUniqueClash(error)) {
        // Files stored for a team that was never created are deleted, not
        // left in the database.
        await discardTeamFiles(teamId);
        throw error;
      }
      // Either a double-click landed first (same idempotency key), or two
      // brand-new counters raced to be created. Look, then retry.
      const winner = await db.competitionTeam.findUnique({ where: { idempotencyKey } });
      if (winner) {
        await discardTeamFiles(teamId);
        return finishRegistration(winner, form.id, definition.receipt, false);
      }
    }
  }
  if (!created) {
    await discardTeamFiles(teamId);
    return { error: "We could not save that just now. Please try again in a moment." };
  }

  await audit(null, "competition.registered", {
    type: "form",
    id: form.id,
    detail: `Registered ${created.teamCode} "${created.teamName}" (${created.memberCount} member${created.memberCount === 1 ? "" : "s"}) from ${ip}`,
  });

  // The AI slip check runs only after the answer has gone back to the team,
  // and nothing it does can fail the registration.
  if (created.track === "external") {
    const createdId = created.id;
    try {
      after(() => runSlipCheck(createdId).then(() => undefined, () => undefined));
    } catch {
      // Outside a request (tests, scripts): skip the check.
    }
  }

  return finishRegistration(created, form.id, definition.receipt, true, token);
}

async function finishRegistration(
  team: { id: string; teamCode: string; teamName: string; representativeEmail: string },
  formId: string,
  receiptTemplate: string,
  fresh: boolean,
  existingToken?: string,
): Promise<RegisterState> {
  let token = existingToken;
  if (!token) {
    token = newContinuationToken();
    await db.competitionTeam.update({
      where: { id: team.id },
      data: { continuationHash: hashToken(token), continuationIssuedAt: new Date() },
    });
  }
  const origin = await appOrigin();
  const continueUrl = `${origin}${continuationPath(formId, token)}`;
  const emailed = fresh ? await emailLink(team.representativeEmail, team.teamCode, team.teamName, continueUrl) : false;

  return {
    done: {
      teamCode: team.teamCode,
      teamName: team.teamName,
      receipt: fillReceipt(receiptTemplate, { teamId: team.teamCode }),
      continueUrl,
      emailed,
    },
  };
}
