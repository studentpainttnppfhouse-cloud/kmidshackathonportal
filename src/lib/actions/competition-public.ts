"use server";

import { finalistWindow } from "@/lib/competition/finalist-window";
import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { clientIp, looksAutomated, appOrigin } from "@/lib/request";
import { RULES, rateLimitShared, retryMessage } from "@/lib/rate-limit";
import { MAX_UPLOAD_BYTES } from "@/lib/attachments";
import { mailEnabled } from "@/lib/mail";
import {
  keyQuestionIds,
  validateQuestions,
  type CAnswers,
} from "@/lib/competition/schema";
import {
  availability,
  bangkokTimestamp,
  continuationPath,
  fillReceipt,
  hashToken,
  loadPublicWorkflow,
  newContinuationToken,
  submissionReference,
  teamByToken,
} from "@/lib/competition/server";

import { emailLink } from "@/lib/competition/public-mail";
export type { RegisterState } from "@/lib/competition/public-mail";
import { teamForApplication } from "@/lib/applicant/workflow";

export type StageState = {
  error?: string;
  field?: string;
  done?: { receipt: string; reference: string; at: string };
};

const PUBLIC_RULE = { limit: 10, windowMs: 10 * 60 * 1000, blockMs: 15 * 60 * 1000 };

function isUniqueClash(error: unknown): boolean {
  return (error as { code?: string })?.code === "P2002";
}

// Lost link
// ---------------------------------------------------------------------------

/**
 * Emails a fresh link to the registered representative. The page always says
 * the same thing, whether or not the team ID and email matched, so the form
 * cannot be used to find out which teams exist or who represents them.
 */
export async function recoverTeamLink(
  _prev: { ok?: string; error?: string },
  formData: FormData,
): Promise<{ ok?: string; error?: string }> {
  const formId = String(formData.get("formId") ?? "");
  const ip = await clientIp();
  const limit = await rateLimitShared(`competition-recover:${ip}`, RULES.recovery);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  if (looksAutomated(formData)) return { ok: SAME_ANSWER };

  if (!mailEnabled()) {
    return { error: "Email is not set up for this form yet. Please contact the organizers for a new link." };
  }

  const loaded = await loadPublicWorkflow(formId);
  if (!loaded || loaded.workflow.status !== "published") return { ok: SAME_ANSWER };

  const code = String(formData.get("teamCode") ?? "").trim().toLowerCase();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^(internal|external)\d{2,6}$/.test(code) || email.length > 254) return { ok: SAME_ANSWER };

  // Per team, as well as per connection: each match replaces the team's link,
  // so this stops someone who knows a team code and email from cutting the
  // team off over and over.
  const perTeam = await rateLimitShared(`competition-recover-team:${loaded.workflow.id}:${code}`, RULES.recovery);
  if (!perTeam.ok) return { ok: SAME_ANSWER };

  const origin = await appOrigin();
  const formIdForLink = loaded.form.id;
  const workflowId = loaded.workflow.id;
  // The lookup, the new link and the email all happen after the answer is
  // sent, so the response takes the same time whether or not anything matched.
  after(async () => {
    const team = await db.competitionTeam.findFirst({ where: { workflowId, teamCode: code } });
    if (!team || team.representativeEmail !== email) return;
    const token = newContinuationToken();
    await db.competitionTeam.update({
      where: { id: team.id },
      data: { continuationHash: hashToken(token), continuationIssuedAt: new Date() },
    });
    const url = `${origin}${continuationPath(formIdForLink, token)}`;
    await emailLink(team.representativeEmail, team.teamCode, team.teamName, url);
    await audit(null, "competition.link.reissued", {
      type: "form",
      id: formIdForLink,
      detail: `New team link emailed for ${team.teamCode} (the old one no longer works)`,
    });
  });
  return { ok: SAME_ANSWER };
}

const SAME_ANSWER =
  "If that team ID and email match a registration, a new link is on its way to the representative's inbox. Any older link stops working. Check junk and spam too.";

// ---------------------------------------------------------------------------
// Stage F: Round 1 work
// ---------------------------------------------------------------------------

export async function submitRoundOne(_prev: StageState, formData: FormData): Promise<StageState> {
  return submitStage("F", formData);
}

export async function submitFinalistConfirmation(_prev: StageState, formData: FormData): Promise<StageState> {
  return submitStage("H", formData);
}

async function submitStage(stage: "F" | "H", formData: FormData): Promise<StageState> {
  const ip = await clientIp();
  const limit = await rateLimitShared(`competition-stage:${ip}`, PUBLIC_RULE);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  if (looksAutomated(formData)) return { error: "That did not go through. Please reload the page and try again." };

  const formId = String(formData.get("formId") ?? "");
  const token = String(formData.get("token") ?? "");

  const loaded = await loadPublicWorkflow(formId);
  const team = token.startsWith("app:") ? await teamForApplication(token.slice(4)) : await teamByToken(token);
  // The link has to belong to this very form. A link from the internal track
  // never opens an external team, whatever the URL says.
  if (!loaded || !team || team.workflowId !== loaded.workflow.id) {
    return { error: "This link is not valid any more. Use the newest link sent to your team." };
  }
  const { workflow, definition } = loaded;

  if (team.registrationStatus === "withdrawn" || team.registrationStatus === "rejected") {
    return { error: "This registration is no longer active. Please contact the organizers." };
  }

  if (stage === "F") {
    const state = availability(workflow);
    if (state !== "open") {
      return { error: state === "closed" ? "The Round 1 deadline has passed." : "Round 1 submission is not open." };
    }
  } else {
    // Stage H is a private draft until the owner switches it on, and then only
    // for teams staff have marked as finalists.
    if (workflow.status !== "published" || !workflow.stageHActive || !team.finalist || !team.submissions.some(s=>s.stage==="F" && s.status==="final") || finalistWindow() !== "open") {
      return { error: "This step is not available." };
    }
  }

  const existing = team.submissions.find((s) => s.stage === stage);
  if (stage === "H" && existing?.status === "final") {
    return { error: "Your answers are already submitted and locked." };
  }

  const memberNames = Array.from({ length: team.memberCount }, (_, i) => {
    const answers = (team.registration as { answers?: CAnswers }).answers ?? {};
    return answers[keyQuestionIds(workflow.track).memberName(i + 1)] ?? `Member ${i + 1}`;
  });

  const stageDef = stage === "F" ? definition.f : definition.h;
  const validated = validateQuestions(stageDef.sections, formData, {
    members: team.memberCount,
    maxBytes: MAX_UPLOAD_BYTES,
    memberNames,
  });
  if (!validated.ok) return { error: validated.error, field: validated.field };
  if (Object.keys(validated.files).length > 0) return { error: "This step does not take file uploads." };

  const now = new Date();
  const reference = submissionReference(stage, team.teamCode);
  // A reopened entry keeps what it said before, so a staff correction is never
  // a silent overwrite.
  const previous = existing?.payload as { history?: Prisma.InputJsonValue[]; answers?: Prisma.InputJsonValue; shown?: Prisma.InputJsonValue } | undefined;
  const history: Prisma.InputJsonValue[] = existing
    ? [...(previous?.history ?? []), { answers: previous?.answers ?? {}, shown: previous?.shown ?? [], reference: existing.reference, submittedAt: existing.finalizedAt?.toISOString() ?? null }]
    : [];
  const payload = { answers: validated.answers, flags: validated.flags, shown: validated.shown.map((q) => q.id), history };

  try {
    if (existing) {
      // Guard against concurrent corrections from two tabs.
      const updated = await db.competitionSubmission.updateMany({
        where: { id: existing.id, updatedAt: existing.updatedAt, status: stage === "F" ? existing.status : "reopened" },
        data: {
          status: "final",
          payload,
          schemaVersion: workflow.version,
          reference,
          finalizedAt: now,
          archiveStatus: "not_archived",
          archiveNote: null,
          archivedAt: null,
          archivedById: null,
        },
      });
      if (updated.count === 0) return { error: "Your answers are already submitted and locked." };
    } else {
      await db.competitionSubmission.create({
        data: {
          teamId: team.id,
          stage,
          status: "final",
          payload,
          schemaVersion: workflow.version,
          reference,
          finalizedAt: now,
        },
      });
    }
  } catch (error) {
    if (isUniqueClash(error)) return { error: "Your answers are already submitted and locked." };
    throw error;
  }

  if (stage === "F" && team.accessChecked) await db.competitionTeam.update({ where: { id: team.id }, data: { accessChecked: false } });
  await audit(null, stage === "F" ? "competition.round1.submitted" : "competition.finalist.confirmed", {
    type: "form",
    id: loaded.form.id,
    detail: `${team.teamCode} submitted stage ${stage} (${reference})`,
  });

  const at = bangkokTimestamp(now);
  return {
    done: {
      reference,
      at,
      receipt: fillReceipt(stageDef.receipt, { teamId: team.teamCode, BangkokTimestamp: at, submissionReference: reference }),
    },
  };
}
