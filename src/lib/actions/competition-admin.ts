"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireViewer } from "@/lib/authorize";
import { canCompetition, type CompetitionOp, type Viewer } from "@/lib/policy";
import { appOrigin } from "@/lib/request";
import { mailEnabled, sendMail } from "@/lib/mail";
import { consentRecipients, consentPartState, parsePart, type ConsentPart } from "@/lib/competition/consent";
import { consentEmail } from "@/lib/competition/emails";
import { rateLimit, rateLimitShared, retryMessage, RULES } from "@/lib/rate-limit";
import { runSlipCheck } from "@/lib/competition/slip-check";
import { installCompetitionTemplates } from "@/lib/competition/install";
import { buildTemplate } from "@/lib/competition/templates";
import {
  checkCompetitionDefinition,
  hasOptions,
  isBuilderType,
  isProtectedQuestion,
  NEW_ID_PATTERN,
  parseCompetitionDefinition,
  parseSettings,
  settingsSchema,
  type CAnswers,
  unresolvedSettings,
  type CQuestion,
  type CSection,
  type CStage,
  type CompetitionDefinition,
  type Track,
} from "@/lib/competition/schema";
import {
  continuationPath,
  hashToken,
  loadWorkflow,
  newContinuationToken,
  parseBangkokLocal,
} from "@/lib/competition/server";

/**
 * Running the competition forms: installing, editing, publishing, reviewing.
 * Every action re-checks `canCompetition` itself; a hidden button is not a
 * permission.
 */

export type AdminState = { error?: string; ok?: string; link?: string };

async function guard(op: CompetitionOp, options: { publishDelegatedToAdmins?: boolean } = {}): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!canCompetition(viewer, op, options)) {
    await audit(viewer.id, "competition.denied", { type: "competition", detail: `Tried to ${op} without permission` });
    throw new Error("You do not have permission to do that.");
  }
  const limit = rateLimit(`write:${viewer.id}`, RULES.write);
  if (!limit.ok) throw new Error(retryMessage(limit.retryAfter));
  return viewer;
}

function refresh(formId: string) {
  revalidatePath("/forms/competition");
  revalidatePath(`/forms/${formId}`);
}

// ---------------------------------------------------------------------------
// Making forms
// ---------------------------------------------------------------------------

/** Puts the two 2027 drafts on the Forms page if they are not there yet. */
export async function installCompetitionDrafts(): Promise<void> {
  const viewer = await guard("edit");
  const result = await installCompetitionTemplates(db);
  if (!result.ownerFound) await installCompetitionTemplates(db, viewer.id);
  await audit(viewer.id, "competition.installed", {
    type: "competition",
    detail: result.created.length ? `Installed drafts: ${result.created.join(", ")}` : "Drafts were already installed",
  });
  revalidatePath("/forms/competition");
}

/** A fresh, editable draft from a template. Never touches an existing form. */
export async function createFromTemplate(track: Track): Promise<void> {
  const viewer = await guard("edit");
  if (track !== "internal" && track !== "external") throw new Error("Unknown template.");
  const formId = await createWorkflow(viewer.id, buildTemplate(track), {}, "");
  await audit(viewer.id, "competition.created", { type: "form", id: formId, detail: `New ${track} Round 1 draft from template` });
  revalidatePath("/forms/competition");
  redirect(`/forms/${formId}`);
}

/**
 * "Duplicate as draft": questions, wording and settings come across; teams,
 * answers, uploaded files, team links and the published state do not.
 */
export async function duplicateCompetition(formId: string): Promise<void> {
  const viewer = await guard("edit");
  const loaded = await loadWorkflow(formId);
  if (!loaded) throw new Error("That form no longer exists.");
  const copyId = await createWorkflow(viewer.id, loaded.definition, loaded.settings, " (copy)");
  await audit(viewer.id, "competition.duplicated", {
    type: "form",
    id: copyId,
    detail: `Duplicated "${loaded.form.title}" as a draft`,
  });
  revalidatePath("/forms/competition");
  redirect(`/forms/${copyId}`);
}

async function createWorkflow(
  ownerId: string,
  definition: CompetitionDefinition,
  settings: object,
  suffix: string,
): Promise<string> {
  const title = `${definition.title}${suffix}`.slice(0, 200);
  const base = `hackathon-${definition.year}-${definition.track}-${Date.now().toString(36)}`;
  return db.$transaction(async (tx) => {
    const form = await tx.form.create({
      data: {
        title,
        description: "Competition form draft. Not public until the owner publishes it.",
        type: "internal",
        slug: base,
        ownerId,
        departmentId: null,
        isOpen: false,
        year: definition.year,
      },
      select: { id: true },
    });
    await tx.competitionWorkflow.create({
      data: {
        formId: form.id,
        year: definition.year,
        track: definition.track,
        templateKey: definition.templateKey,
        status: "draft",
        settings: { ...settings, publishDelegatedToAdmins: false } as Prisma.InputJsonValue,
        definition: { ...definition, title } as Prisma.InputJsonValue,
        version: 1,
      },
    });
    return form.id;
  });
}

// ---------------------------------------------------------------------------
// Settings and publishing
// ---------------------------------------------------------------------------

export async function saveCompetitionSettings(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("edit");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const formId = String(formData.get("formId") ?? "");
  const loaded = await loadWorkflow(formId);
  if (!loaded) return { error: "That form no longer exists." };

  const text = (key: string) => String(formData.get(key) ?? "");
  const tick = (key: string) => formData.get(key) === "on";

  const current = loaded.settings;
  const external = loaded.workflow.track === "external";

  // Payment images arrive as one JSON list of small data URLs.
  let paymentImages = current.paymentImages;
  if (external) {
    try {
      const list: unknown = JSON.parse(text("paymentImages") || "[]");
      if (!Array.isArray(list) || list.some((item) => typeof item !== "string")) throw new Error("bad list");
      paymentImages = list as string[];
    } catch {
      return { error: "The payment images could not be read. Remove them and add them again." };
    }
  }

  // Start from what is saved, so settings this form does not show (the consent
  // texts, "defaults applied") are never wiped by a save.
  const parsed = settingsSchema.safeParse({
    ...current,
    rulesUrl: text("rulesUrl"),
    privacyUrl: text("privacyUrl"),
    promptUrl: text("promptUrl"),
    rubricUrl: text("rubricUrl"),
    rulesContent: text("rulesContent"),
    privacyPending: current.privacyPending && !tick("approvePrivacy"),
    privacyContent: text("privacyContent"),
    closeTimeConfirmed: tick("closeTimeConfirmed"),
    internalDeadlineConfirmed: external ? current.internalDeadlineConfirmed : tick("internalDeadlineConfirmed"),
    ...(external
      ? {
          payeeName: text("payeeName"),
          bankName: text("bankName"),
          accountNumber: text("accountNumber"),
          promptPayId: text("promptPayId"),
          paymentQr: formData.get("paymentQrClear") === "1" ? "" : text("paymentQr") || current.paymentQr,
          paymentInstructions: text("paymentInstructions"),
          paymentImages,
          expectedFee: text("expectedFee") || "599",
          refundPolicy: text("refundPolicy"),
          capacity: text("capacity"),
          capacityDecided: tick("capacityDecided"),
          capacityNote: text("capacityNote"),
        }
      : {}),
    guardianConsentText: text("guardianConsentText"),
    finalPromptNote: text("finalPromptNote"),
    aiRulesNote: text("aiRulesNote"),
    // Only the owner hands publishing to admins.
    publishDelegatedToAdmins: viewer.tier === "T4_OWNER" ? tick("publishDelegatedToAdmins") : current.publishDelegatedToAdmins,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Those settings are not valid." };

  const opensRaw = text("opensAt");
  const closesRaw = text("closesAt");
  const opensAt = opensRaw ? parseBangkokLocal(opensRaw) : null;
  const closesAt = closesRaw ? parseBangkokLocal(closesRaw) : null;
  if (opensRaw && !opensAt) return { error: "The opening time is not a valid date and time." };
  if (closesRaw && !closesAt) return { error: "The closing time is not a valid date and time." };
  if (opensAt && closesAt && closesAt.getTime() <= opensAt.getTime()) {
    return { error: "The closing time has to be after the opening time." };
  }

  if (loaded.workflow.status === "published") {
    const blocking = unresolvedSettings(loaded.workflow.track, parsed.data, { opensAt, closesAt }).filter(
      (i) => i.blocksPublish,
    );
    if (blocking.length > 0) {
      return { error: `This form is published, so these cannot be left empty: ${blocking.map((i) => i.label).join(", ")}.` };
    }
  }

  await db.competitionWorkflow.update({
    where: { id: loaded.workflow.id },
    data: { settings: parsed.data, opensAt, closesAt },
  });
  await audit(viewer.id, "competition.settings.saved", {
    type: "form",
    id: formId,
    detail: `Saved settings for "${loaded.form.title}"`,
  });
  refresh(formId);
  return { ok: "Settings saved." };
}

export async function setCompetitionPublished(formId: string, publish: boolean): Promise<void> {
  const loaded = await loadWorkflow(formId);
  if (!loaded) throw new Error("That form no longer exists.");
  const viewer = await guard("publish", { publishDelegatedToAdmins: loaded.settings.publishDelegatedToAdmins });

  if (publish) {
    const blocking = unresolvedSettings(loaded.workflow.track, loaded.settings, loaded.workflow).filter(
      (i) => i.blocksPublish,
    );
    if (blocking.length > 0) throw new Error(`Still needed before publishing: ${blocking.map((i) => i.label).join(", ")}.`);
  }

  await db.competitionWorkflow.update({
    where: { id: loaded.workflow.id },
    data: { status: publish ? "published" : "draft" },
  });
  await db.form.update({ where: { id: formId }, data: { isOpen: publish } });
  await audit(viewer.id, publish ? "competition.published" : "competition.unpublished", {
    type: "form",
    id: formId,
    detail: `${publish ? "Published" : "Took down"} "${loaded.form.title}"`,
  });
  refresh(formId);
}

/** Stage H, finalist confirmation. The owner's switch, and nobody else's. */
export async function setStageH(formId: string, active: boolean): Promise<void> {
  const viewer = await guard("correct");
  const loaded = await loadWorkflow(formId);
  if (!loaded) throw new Error("That form no longer exists.");
  if (active && loaded.settings.guardianConsentText === "") {
    throw new Error("Add the approved guardian consent text before turning on finalist confirmation.");
  }
  await db.competitionWorkflow.update({ where: { id: loaded.workflow.id }, data: { stageHActive: active } });
  await audit(viewer.id, active ? "competition.stage_h.activated" : "competition.stage_h.deactivated", {
    type: "form",
    id: formId,
    detail: `${active ? "Opened" : "Closed"} finalist confirmation on "${loaded.form.title}"`,
  });
  refresh(formId);
}

// ---------------------------------------------------------------------------
// Editing the wording
// ---------------------------------------------------------------------------

/**
 * Saves edited wording. Only text is taken from the browser: labels, help,
 * section intros, receipts, and a small set of switches. Question ids, types,
 * options, the member repeat, the stop rules and the locked required flags are
 * copied from the stored definition, so an edit can reword a form but can
 * never quietly change what it collects or how it is checked.
 */
export async function saveCompetitionDefinition(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("edit");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const formId = String(formData.get("formId") ?? "");
  const loaded = await loadWorkflow(formId);
  if (!loaded) return { error: "That form no longer exists." };

  let edited: unknown;
  try {
    edited = JSON.parse(String(formData.get("definition") ?? ""));
  } catch {
    return { error: "The edits could not be read. Reload and try again." };
  }
  const incoming = parseCompetitionDefinition(edited);
  if (!incoming) return { error: "Something in those edits is too long or empty. Check the highlighted fields." };

  const merged = mergeEdits(loaded.definition, incoming);
  const problem = checkCompetitionDefinition(merged);
  if (problem) return { error: problem };
  const valid = parseCompetitionDefinition(merged);
  if (!valid) return { error: "Those edits could not be saved." };

  await db.$transaction([
    db.competitionWorkflow.update({
      where: { id: loaded.workflow.id },
      data: { definition: valid, version: { increment: 1 } },
    }),
    db.form.update({ where: { id: formId }, data: { title: valid.title } }),
  ]);
  await audit(viewer.id, "competition.definition.saved", {
    type: "form",
    id: formId,
    detail: `Edited the questions of "${valid.title}"`,
  });
  refresh(formId);
  return { ok: "Saved. New answers use this version; earlier answers keep the version they were given under." };
}

type ListKey = "questions" | "memberQuestions" | "after";

/** A protected question: only its wording, required flag and document switch change. */
function mergeProtected(stored: CQuestion, incoming: CQuestion): CQuestion {
  return {
    ...stored,
    label: incoming.label,
    help: incoming.help || undefined,
    confirmLabel: stored.type === "confirm" ? incoming.confirmLabel || stored.confirmLabel : stored.confirmLabel,
    required: stored.locked ? stored.required : incoming.required,
    enabled: stored.type === "document" ? incoming.enabled !== false : stored.enabled,
  };
}

/** An ordinary question, as the builder left it. Only builder fields are taken. */
function cleanQuestion(id: string, incoming: CQuestion, base?: CQuestion): CQuestion | null {
  if (!isBuilderType(incoming.type)) return null;
  const out: CQuestion = {
    ...(base ?? {}),
    id,
    type: incoming.type,
    label: incoming.label,
    help: incoming.help || undefined,
    required: incoming.required,
  };
  if (hasOptions(incoming.type)) {
    const options = Array.from(new Set((incoming.options ?? []).map((o) => o.trim()).filter(Boolean))).slice(0, 12);
    out.options = options;
  } else {
    delete out.options;
  }
  if (incoming.type === "confirm") out.confirmLabel = incoming.confirmLabel || "I confirm";
  else delete out.confirmLabel;
  if (incoming.type === "document") out.enabled = incoming.enabled !== false;
  else delete out.enabled;
  if (out.type !== base?.type) delete out.expect;
  return out;
}

/**
 * One question list, rebuilt in the builder's order. Ordinary questions can be
 * added, retyped, reordered and deleted. Protected ones keep their structure
 * and are put back if a request leaves them out.
 */
function mergeList(
  stored: CQuestion[] | undefined,
  incoming: CQuestion[] | undefined,
  ctx: { definition: CompetitionDefinition; takenIds: Set<string>; member: boolean },
): CQuestion[] | undefined {
  if (!stored && !incoming?.length) return stored;
  const byId = new Map((stored ?? []).map((q) => [q.id, q]));
  const out: CQuestion[] = [];
  const used = new Set<string>();
  for (const q of incoming ?? []) {
    if (used.has(q.id)) continue;
    const old = byId.get(q.id);
    if (old) {
      used.add(q.id);
      if (isProtectedQuestion(old, ctx.definition)) out.push(mergeProtected(old, q));
      else {
        const clean = cleanQuestion(old.id, q, old);
        if (clean) out.push(clean);
      }
      continue;
    }
    // A new question: the id must be builder-made, unused anywhere, and fit the list.
    if (!NEW_ID_PATTERN.test(q.id) || ctx.takenIds.has(q.id)) continue;
    if (q.id.includes("{n}") !== ctx.member) continue;
    const clean = cleanQuestion(q.id, q);
    if (clean) {
      ctx.takenIds.add(q.id);
      used.add(q.id);
      out.push(clean);
    }
  }
  (stored ?? []).forEach((q, index) => {
    if (used.has(q.id) || !isProtectedQuestion(q, ctx.definition)) return;
    out.splice(Math.min(index, out.length), 0, q);
  });
  return out;
}

function mergeSection(stored: CSection, incoming: CSection | undefined, ctx: { definition: CompetitionDefinition; takenIds: Set<string> }): CSection {
  const list = (key: ListKey) =>
    mergeList(stored[key], incoming ? incoming[key] : stored[key], { ...ctx, member: key === "memberQuestions" });
  return {
    ...stored,
    title: incoming?.title ?? stored.title,
    intro: incoming ? incoming.intro || undefined : stored.intro,
    questions: list("questions") ?? [],
    memberQuestions: list("memberQuestions"),
    after: list("after"),
  };
}

function mergeStage(stored: CStage, incoming: CStage, ctx: { definition: CompetitionDefinition; takenIds: Set<string> }): CStage {
  const sections = new Map(incoming.sections.map((s) => [s.key, s]));
  return {
    ...stored,
    title: incoming.title,
    intro: incoming.intro,
    submitLabel: incoming.submitLabel,
    receipt: incoming.receipt,
    sections: stored.sections.map((s) => mergeSection(s, sections.get(s.key), ctx)),
  };
}

/** Every id the stored form has ever used, so a new question never takes one. */
function allIds(definition: CompetitionDefinition): Set<string> {
  return new Set(
    [...definition.sections, ...definition.f.sections, ...definition.h.sections].flatMap((s) =>
      [...s.questions, ...(s.memberQuestions ?? []), ...(s.after ?? [])].map((q) => q.id),
    ),
  );
}

function mergeEdits(stored: CompetitionDefinition, incoming: CompetitionDefinition): CompetitionDefinition {
  const ctx = { definition: stored, takenIds: allIds(stored) };
  const sections = new Map(incoming.sections.map((s) => [s.key, s]));
  return {
    ...stored,
    title: incoming.title,
    intro: incoming.intro,
    registerLabel: incoming.registerLabel,
    receipt: incoming.receipt,
    sections: stored.sections.map((s) => mergeSection(s, sections.get(s.key), ctx)),
    f: mergeStage(stored.f, incoming.f, ctx),
    h: mergeStage(stored.h, incoming.h, ctx),
  };
}

// ---------------------------------------------------------------------------
// Reviewing teams
// ---------------------------------------------------------------------------

const PAYMENT = ["pending", "verified", "flagged"] as const;
const REGISTRATION = ["registered", "accepted", "rejected", "withdrawn"] as const;

export async function reviewTeam(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("review");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const teamId = String(formData.get("teamId") ?? "");
  const team = await db.competitionTeam.findUnique({ where: { id: teamId }, include: { workflow: true } });
  if (!team) return { error: "That team no longer exists." };

  const data: Prisma.CompetitionTeamUpdateInput = {};
  const changes: string[] = [];

  const payment = String(formData.get("paymentStatus") ?? "");
  if (team.track === "external" && (PAYMENT as readonly string[]).includes(payment) && payment !== team.paymentStatus) {
    data.paymentStatus = payment;
    changes.push(`payment ${team.paymentStatus} → ${payment}`);
  }
  const registration = String(formData.get("registrationStatus") ?? "");
  if ((REGISTRATION as readonly string[]).includes(registration) && registration !== team.registrationStatus) {
    data.registrationStatus = registration;
    changes.push(`registration ${team.registrationStatus} → ${registration}`);
  }
  const accessChecked = formData.get("accessChecked") === "on";
  if (accessChecked !== team.accessChecked) {
    data.accessChecked = accessChecked;
    changes.push(`access checked ${accessChecked ? "yes" : "no"}`);
  }
  const notes = String(formData.get("staffNotes") ?? "").trim().slice(0, 5000);
  if (notes !== (team.staffNotes ?? "")) {
    data.staffNotes = notes || null;
    changes.push("staff notes");
  }

  // Choosing finalists is an admin decision, not a head's.
  const finalist = formData.get("finalist") === "on";
  if (finalist !== team.finalist) {
    if (!canCompetition(viewer, "edit")) return { error: "Only admins and the owner select finalists." };
    data.finalist = finalist;
    changes.push(`finalist ${finalist ? "selected" : "removed"}`);
  }

  if (changes.length === 0) return { ok: "Nothing changed." };
  await db.competitionTeam.update({ where: { id: team.id }, data });
  const newlyAccepted = data.registrationStatus === "accepted";
  const newlyFinalist = data.finalist === true;
  await audit(viewer.id, "competition.team.reviewed", {
    type: "form",
    id: team.workflow.formId,
    detail: `${team.teamCode}: ${changes.join(", ")}`,
  });
  refresh(team.workflow.formId);
  revalidatePath(`/forms/${team.workflow.formId}/teams/${team.id}`);

  const sentNotes: string[] = [];
  if (newlyAccepted) sentNotes.push(await sendConsentLinks(viewer.id, team.id, 1));
  if (newlyFinalist) sentNotes.push(await sendConsentLinks(viewer.id, team.id, 2));
  return { ok: ["Saved.", ...sentNotes].join(" ") };
}

/**
 * Makes a fresh team link (the old one stops working) and emails the consent
 * form for one part to every member. Returns a sentence saying what happened.
 */
async function sendConsentLinks(actorId: string, teamId: string, part: ConsentPart): Promise<string> {
  const team = await db.competitionTeam.findUnique({ where: { id: teamId }, include: { workflow: true } });
  if (!team) return "Team not found.";
  const settings = parseSettings(team.workflow.settings);
  const state = consentPartState(part, settings, team);
  if (!state.open) return `Consent Part ${part} email not sent: ${state.reason}`;
  if (!mailEnabled()) return `Consent Part ${part} email not sent: email is not set up.`;
  const answers = ((team.registration as { answers?: CAnswers }).answers ?? {}) as CAnswers;
  const to = consentRecipients(team.track === "external" ? "external" : "internal", team.memberCount, answers, team.representativeEmail);
  if (to.length === 0) return `Consent Part ${part} email not sent: no member emails.`;

  const token = newContinuationToken();
  await db.competitionTeam.update({
    where: { id: team.id },
    data: { continuationHash: hashToken(token), continuationIssuedAt: new Date() },
  });
  const url = `${await appOrigin()}${continuationPath(team.workflow.formId, token)}`;
  const due = part === 1 ? settings.consentRound1Due : settings.consentRound2Due;
  const mail = consentEmail(part, team, url, due || undefined);
  const results = await Promise.all(to.map((address) => sendMail(address, mail.subject, mail.html, mail.text)));
  const sent = results.filter(Boolean).length;
  await audit(actorId, "competition.consent.emailed", {
    type: "form",
    id: team.workflow.formId,
    detail: `${team.teamCode} consent Part ${part}: emailed ${sent} of ${to.length} (new team link made)`,
  });
  return sent === to.length
    ? `Consent Part ${part} link emailed to ${sent} address${sent === 1 ? "" : "es"}. Older team links stopped working.`
    : `Consent Part ${part}: ${sent} of ${to.length} emails went out. Older team links stopped working.`;
}

/** Staff: send the consent link for one part again. Makes a new team link. */
export async function resendConsentEmail(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("review");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const part = parsePart(formData.get("part"));
  const teamId = String(formData.get("teamId") ?? "");
  if (!part) return { error: "Choose Part 1 or Part 2." };
  const team = await db.competitionTeam.findUnique({ where: { id: teamId }, select: { id: true, workflow: { select: { formId: true } } } });
  if (!team) return { error: "That team no longer exists." };
  const message = await sendConsentLinks(viewer.id, team.id, part);
  revalidatePath(`/forms/${team.workflow.formId}/teams/${team.id}`);
  return message.includes("not sent") ? { error: message } : { ok: message };
}

/** Staff record that they made the organizer copy of a submitted folder. */
export async function recordArchive(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("review");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const submissionId = String(formData.get("submissionId") ?? "");
  const note = String(formData.get("archiveNote") ?? "").trim().slice(0, 2000);
  if (note.length < 3) return { error: "Say where the copy is kept, e.g. the organizer Drive folder." };
  const submission = await db.competitionSubmission.findUnique({
    where: { id: submissionId },
    include: { team: { include: { workflow: true } } },
  });
  if (!submission || submission.status !== "final") return { error: "Only a final submission can be archived." };
  await db.competitionSubmission.update({
    where: { id: submission.id },
    data: { archiveStatus: "archived", archivedAt: new Date(), archivedById: viewer.id, archiveNote: note },
  });
  await audit(viewer.id, "competition.submission.archived", {
    type: "form",
    id: submission.team.workflow.formId,
    detail: `${submission.team.teamCode} stage ${submission.stage} archived: ${note}`,
  });
  refresh(submission.team.workflow.formId);
  revalidatePath(`/forms/${submission.team.workflow.formId}/teams/${submission.teamId}`);
  return { ok: "Archive recorded." };
}

/**
 * The audited exception to "final means final". Owner only, with a reason.
 * The locked answers are kept in the entry's history when the team submits
 * again, so nothing is overwritten.
 */
export async function reopenSubmission(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("correct");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const submissionId = String(formData.get("submissionId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (reason.length < 10) return { error: "Write down why this entry is being reopened (at least a sentence)." };
  const submission = await db.competitionSubmission.findUnique({
    where: { id: submissionId },
    include: { team: { include: { workflow: true } } },
  });
  if (!submission || submission.status !== "final") return { error: "Only a final submission can be reopened." };
  await db.competitionSubmission.update({ where: { id: submission.id }, data: { status: "reopened" } });
  await audit(viewer.id, "competition.submission.reopened", {
    type: "form",
    id: submission.team.workflow.formId,
    detail: `${submission.team.teamCode} stage ${submission.stage} (${submission.reference}) reopened: ${reason}`,
  });
  refresh(submission.team.workflow.formId);
  revalidatePath(`/forms/${submission.team.workflow.formId}/teams/${submission.teamId}`);
  return { ok: "Reopened. The team can submit once more through their link." };
}

/**
 * A new private link for a team, shown once to the staff member so they can
 * pass it on. The old link stops working at once.
 */
export async function issueTeamLink(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("edit");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const teamId = String(formData.get("teamId") ?? "");
  const team = await db.competitionTeam.findUnique({ where: { id: teamId }, include: { workflow: true } });
  if (!team) return { error: "That team no longer exists." };
  const token = newContinuationToken();
  await db.competitionTeam.update({
    where: { id: team.id },
    data: { continuationHash: hashToken(token), continuationIssuedAt: new Date() },
  });
  await audit(viewer.id, "competition.link.reissued", {
    type: "form",
    id: team.workflow.formId,
    detail: `Staff issued a new team link for ${team.teamCode}`,
  });
  return {
    ok: "New link made. The old one no longer works. Send this to the team's representative only.",
    link: `${await appOrigin()}${continuationPath(team.workflow.formId, token)}`,
  };
}

/** Staff preview: never saves anything. */
export async function previewOnly(): Promise<{ error: string }> {
  return { error: "This is a staff preview. Nothing was saved." };
}

/**
 * Owner only: removes a team for good, for example a test registration. The
 * staff member types the team ID and a reason, and both are logged. Its stage
 * entries and judge scores go with it, its uploaded files are soft-deleted, and
 * a linked applicant application goes back to an editable draft. If it was the
 * newest team on its track, the next team reuses its number.
 */
export async function deleteTeam(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("correct");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const teamId = String(formData.get("teamId") ?? "");
  const typed = String(formData.get("confirmCode") ?? "").trim().toLowerCase();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  const team = await db.competitionTeam.findUnique({ where: { id: teamId }, include: { workflow: true } });
  if (!team) return { error: "That team no longer exists." };
  if (typed !== team.teamCode.toLowerCase()) return { error: `Type ${team.teamCode} to confirm.` };
  if (reason.length < 10) return { error: "Write down why this team is being deleted (at least a sentence)." };

  await db.$transaction(async (tx) => {
    const submissions = await tx.competitionSubmission.findMany({ where: { teamId: team.id }, select: { id: true } });
    const ids = submissions.map((s) => s.id);
    if (ids.length) await tx.competitionScore.deleteMany({ where: { submissionId: { in: ids } } });
    await tx.competitionSubmission.deleteMany({ where: { teamId: team.id } });
    await tx.attachment.updateMany({
      where: { parentId: team.id, parentType: { in: ["competition_team", "competition_identity"] }, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    await tx.applicantApplication.updateMany({
      where: { teamId: team.id },
      data: { teamId: null, status: "draft", submittedAt: null, claimedAt: null },
    });
    await tx.competitionTeam.delete({ where: { id: team.id } });
    // Hand the number back only if nothing came after it.
    await tx.$queryRaw`SELECT year FROM competition_counters WHERE year = ${team.year} AND track = ${team.track} FOR UPDATE`;
    const counter = await tx.competitionCounter.findUnique({ where: { year_track: { year: team.year, track: team.track } } });
    if (counter && counter.next === team.seq) {
      const last = await tx.competitionTeam.aggregate({ where: { year: team.year, track: team.track }, _max: { seq: true } });
      await tx.competitionCounter.update({
        where: { year_track: { year: team.year, track: team.track } },
        data: { next: last._max.seq ?? 0 },
      });
    }
  });
  await audit(viewer.id, "competition.team.deleted", {
    type: "form",
    id: team.workflow.formId,
    detail: `${team.teamCode} (${team.teamName}) deleted: ${reason}`,
  });
  refresh(team.workflow.formId);
  redirect(`/forms/${team.workflow.formId}`);
}

/**
 * Staff: run the AI payment slip check again. It is only a hint, never changes
 * payment status, and a failure here is shown as a message, nothing more.
 */
export async function recheckSlip(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("review");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const teamId = String(formData.get("teamId") ?? "");
  const team = await db.competitionTeam.findUnique({ where: { id: teamId }, select: { id: true, track: true, workflow: { select: { formId: true } } } });
  if (!team || team.track !== "external") return { error: "Only external teams have a payment slip." };
  const limit = await rateLimitShared(`competition-slip-recheck:${viewer.id}`, { limit: 20, windowMs: 3600 * 1000, blockMs: 15 * 60 * 1000 });
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  const outcome = await runSlipCheck(team.id);
  revalidatePath(`/forms/${team.workflow.formId}/teams/${team.id}`);
  return outcome.status === "done" ? { ok: "Checked." } : { error: outcome.summary };
}

/**
 * One click from the slip QR card: mark an external team's payment as
 * verified. Staff press it after checking the slip and the school account; the
 * QR check itself never changes payment status.
 */
export async function confirmPayment(_prev: AdminState, formData: FormData): Promise<AdminState> {
  let viewer: Viewer;
  try {
    viewer = await guard("review");
  } catch (error) {
    return { error: (error as Error).message };
  }
  const teamId = String(formData.get("teamId") ?? "");
  const team = await db.competitionTeam.findUnique({
    where: { id: teamId },
    select: { id: true, track: true, teamCode: true, paymentStatus: true, workflow: { select: { formId: true } } },
  });
  if (!team || team.track !== "external") return { error: "Only external teams pay a fee." };
  if (team.paymentStatus === "verified") return { ok: "Payment is already verified." };
  await db.competitionTeam.update({ where: { id: team.id }, data: { paymentStatus: "verified" } });
  const note = String(formData.get("note") ?? "").slice(0, 200);
  await audit(viewer.id, "competition.team.reviewed", {
    type: "form",
    id: team.workflow.formId,
    detail: `${team.teamCode}: payment ${team.paymentStatus} → verified (confirmed from slip QR check${note ? `, ${note}` : ""})`,
  });
  refresh(team.workflow.formId);
  revalidatePath(`/forms/${team.workflow.formId}/teams/${team.id}`);
  return { ok: "Payment confirmed as successful." };
}
