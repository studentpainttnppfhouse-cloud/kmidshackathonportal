"use server";

import { internalStartAllowed } from "@/lib/competition/kmids-gate";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import {
  activeFailedLogins,
  generateCode,
  hashCode,
  hashPassword,
  isLockedOut,
  lockoutUntil,
  passwordSchema,
  shouldLock,
  verifyPassword,
} from "@/lib/auth";
import { MAX_FAILED_LOGINS } from "@/lib/constants";
import { RULES, clearRateLimitShared, rateLimitShared, retryMessage } from "@/lib/rate-limit";
import { appOrigin, clientIp, looksAutomated } from "@/lib/request";
import { mailEnabled, sendMail } from "@/lib/mail";
import {
  createApplicantSession,
  destroyApplicantSession,
  getApplicant,
  revokeApplicantSessions,
} from "@/lib/applicant/session";
import {
  APPLICANT_RESET_MINUTES,
  APPLICATIONS_PATH,
  SUBMIT_CLAIM_STALE_MS,
  canEditDraft,
  canStartApplication,
  canSubmit,
  sanitizeDraft,
} from "@/lib/applicant/rules";
import { prepareFiles, restoreFiles } from "@/lib/applicant/draft-files";
import { createHash } from "node:crypto";
import { loadTrackWorkflow } from "@/lib/applicant/workflow";
import { registerCompetitionTeam } from "@/lib/applicant/registration";
import type { RegisterState } from "@/lib/competition/public-mail";
import { availability, loadPublicWorkflow } from "@/lib/competition/server";
import type { DraftState } from "@/components/competition-form";

export type ApplicantFormState = { error?: string; ok?: string };

/** Same trick as staff sign-in: burn bcrypt time when there is no such account. */
const DUMMY_HASH = "$2a$12$pzB42QwnyAJjW0o91ErmaeGHG6Yz4J5Cq2pGL98MllqEiXh5iVnPm";

async function equalizeTiming(password: string): Promise<void> {
  try {
    await verifyPassword(password, DUMMY_HASH);
  } catch {
    // The comparison is the point, not its result.
  }
}

const applicantEmail = z.string().trim().toLowerCase().email("That is not a valid email address.").max(254);
const applicantName = z.string().trim().min(1, "Please enter your name.").max(100, "That name is too long.");

const GENERIC_LOGIN = `That email and password do not match. After ${MAX_FAILED_LOGINS} wrong tries an account is locked for 15 minutes.`;

// ---------------------------------------------------------------------------
// Sign up, sign in, sign out
// ---------------------------------------------------------------------------

export async function signUpApplicant(_prev: ApplicantFormState, formData: FormData): Promise<ApplicantFormState> {
  const ip = await clientIp();
  const limit = await rateLimitShared(`applicant-signup:${ip}`, RULES.code);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  if (looksAutomated(formData)) return { error: "That did not go through. Please reload the page and try again." };

  const name = applicantName.safeParse(String(formData.get("name") ?? ""));
  if (!name.success) return { error: name.error.issues[0].message };
  const email = applicantEmail.safeParse(String(formData.get("email") ?? ""));
  if (!email.success) return { error: email.error.issues[0].message };
  const password = String(formData.get("password") ?? "");
  const checked = passwordSchema.safeParse(password);
  if (!checked.success) return { error: checked.error.issues[0].message };
  if (password !== String(formData.get("confirm") ?? "")) return { error: "The two passwords do not match." };

  const existing = await db.applicantAccount.findUnique({ where: { email: email.data }, select: { id: true } });
  if (existing) {
    await equalizeTiming(password);
    return { error: "An account with that email already exists. Sign in instead, or reset your password." };
  }

  let account;
  try {
    account = await db.applicantAccount.create({
      data: { email: email.data, name: name.data, passwordHash: await hashPassword(password) },
      select: { id: true },
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") {
      return { error: "An account with that email already exists. Sign in instead, or reset your password." };
    }
    throw error;
  }
  await audit(null, "applicant.signed_up", { type: "applicant", id: account.id, detail: "Applicant account created" });
  await createApplicantSession(account.id);
  const track = formData.get("track");
  redirect(APPLICATIONS_PATH + (track === "internal" || track === "external" ? "?track=" + track : ""));
}

export async function signInApplicant(_prev: ApplicantFormState, formData: FormData): Promise<ApplicantFormState> {
  const ip = await clientIp();
  const limit = await rateLimitShared(`applicant-login:${ip}`, RULES.login);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  const password = String(formData.get("password") ?? "");
  if (looksAutomated(formData)) {
    await equalizeTiming("bot");
    return { error: GENERIC_LOGIN };
  }

  const email = applicantEmail.safeParse(String(formData.get("email") ?? ""));
  const account = email.success ? await db.applicantAccount.findUnique({ where: { email: email.data } }) : null;

  if (!account || isLockedOut(account)) {
    await equalizeTiming(password);
    return { error: GENERIC_LOGIN };
  }

  if (!(await verifyPassword(password, account.passwordHash))) {
    const failures = activeFailedLogins(account);
    const lock = shouldLock(failures);
    await db.applicantAccount.update({
      where: { id: account.id },
      data: { failedLogins: lock ? 0 : failures + 1, lockedUntil: lock ? lockoutUntil() : null },
    });
    await audit(null, "applicant.login.failed", {
      type: "applicant",
      id: account.id,
      result: "failed",
      detail: lock ? "Applicant account locked after too many wrong passwords" : "Applicant sign-in failed",
    });
    return { error: GENERIC_LOGIN };
  }

  if (account.failedLogins !== 0 || account.lockedUntil) {
    await db.applicantAccount.update({ where: { id: account.id }, data: { failedLogins: 0, lockedUntil: null } });
  }
  await clearRateLimitShared(`applicant-login:${ip}`);
  await createApplicantSession(account.id);
  const track = formData.get("track");
  redirect(APPLICATIONS_PATH + (track === "internal" || track === "external" ? "?track=" + track : ""));
}

export async function signOutApplicant(): Promise<void> {
  await destroyApplicantSession();
  redirect("/");
}

// ---------------------------------------------------------------------------
// Password reset (email link; needs the mailer, like staff reset)
// ---------------------------------------------------------------------------

const SAME_RESET_ANSWER =
  "If an applicant account exists for that email, a reset link is on its way. Check junk and spam too. The link works once.";

export async function requestApplicantReset(
  _prev: ApplicantFormState,
  formData: FormData,
): Promise<ApplicantFormState> {
  const ip = await clientIp();
  const limit = await rateLimitShared(`applicant-reset:${ip}`, RULES.recovery);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  if (looksAutomated(formData)) return { ok: SAME_RESET_ANSWER };
  if (!mailEnabled()) {
    return { error: "Email is not set up yet. Please contact the organizers to reset your password." };
  }
  const email = applicantEmail.safeParse(String(formData.get("email") ?? ""));
  if (!email.success) return { ok: SAME_RESET_ANSWER };
  const perAccount = await rateLimitShared(`applicant-reset-email:${email.data}`, RULES.recovery);
  if (!perAccount.ok) return { ok: SAME_RESET_ANSWER };

  const origin = await appOrigin();
  // Looked up, created and emailed after the answer goes out, so the response
  // is the same whether or not an account matched.
  after(async () => {
    const account = await db.applicantAccount.findUnique({ where: { email: email.data } });
    if (!account) return;
    const code = generateCode();
    const created = await db.applicantReset.create({
      data: {
        accountId: account.id,
        codeHash: hashCode(code),
        expiresAt: new Date(Date.now() + APPLICANT_RESET_MINUTES * 60 * 1000),
      },
      select: { id: true },
    });
    const url = `${origin}/applicant/reset/${code}`;
    const text = `Open this link to choose a new password for your KMIDS Hackathon applicant account. It works once and expires in ${APPLICANT_RESET_MINUTES} minutes.\n\n${url}\n\nIf you did not ask for this, ignore this email.`;
    const html = `<p>Open this link to choose a new password for your KMIDS Hackathon applicant account. It works once and expires in ${APPLICANT_RESET_MINUTES} minutes.</p><p><a href="${url}">${url}</a></p><p>If you did not ask for this, ignore this email.</p>`;
    const sent = await sendMail(account.email, "Reset your KMIDS Hackathon applicant password", html, text).catch(() => false);
    if (!sent) await db.applicantReset.delete({ where: { id: created.id } }).catch(() => undefined);
    await audit(null, "applicant.reset.requested", {
      type: "applicant",
      id: account.id,
      result: sent ? "success" : "failed",
      detail: sent ? "Reset link emailed" : "Reset email could not be sent",
    });
  });
  return { ok: SAME_RESET_ANSWER };
}

export async function resetApplicantPassword(
  _prev: ApplicantFormState,
  formData: FormData,
): Promise<ApplicantFormState> {
  const ip = await clientIp();
  const limit = await rateLimitShared(`applicant-reset-code:${ip}`, RULES.code);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  const code = String(formData.get("code") ?? "");
  const password = String(formData.get("password") ?? "");
  const checked = passwordSchema.safeParse(password);
  if (!checked.success) return { error: checked.error.issues[0].message };
  if (password !== String(formData.get("confirm") ?? "")) return { error: "The two passwords do not match." };

  const invalid = "That reset link is not valid any more. Ask for a new one.";
  if (code.length < 20 || code.length > 100) return { error: invalid };
  const reset = await db.applicantReset.findUnique({ where: { codeHash: hashCode(code) } });
  if (!reset || reset.usedAt || reset.expiresAt.getTime() < Date.now()) return { error: invalid };

  // Claimed with a conditional update so one link cannot be used twice at once.
  const claimed = await db.applicantReset.updateMany({
    where: { id: reset.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) return { error: invalid };

  await db.applicantAccount.update({
    where: { id: reset.accountId },
    data: { passwordHash: await hashPassword(password), failedLogins: 0, lockedUntil: null },
  });
  await revokeApplicantSessions(reset.accountId);
  await audit(null, "applicant.password.reset", { type: "applicant", id: reset.accountId, detail: "Applicant password reset" });
  redirect("/applicant/login?reset=1");
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

/** Creates an empty draft for exactly one track. */
export async function startApplication(data: FormData): Promise<void> {
  const applicant = await getApplicant();
  if (!applicant) redirect("/applicant/login");

  const limit = await rateLimitShared(`applicant-write:${applicant.id}`, RULES.write);
  if (!limit.ok) redirect(`${APPLICATIONS_PATH}?error=rate`);

  const track = data.get("track");
  if (track !== "external" && track !== "internal") redirect(APPLICATIONS_PATH);
  // Internal is free and KMIDS only: both questions must have been answered
  // yes in the portal. Anyone else is sent to the external track.
  if (track === "internal" && !internalStartAllowed(data)) redirect(`${APPLICATIONS_PATH}?track=external&error=kmids`);
  const loaded = await loadTrackWorkflow(track);
  if (!loaded) redirect(`${APPLICATIONS_PATH}?error=unavailable`);
  if (!canStartApplication(0, availability(loaded.workflow)).ok) redirect(APPLICATIONS_PATH + "?error=closed");
  const created = await db.$transaction(async tx => {
    // Serialize starts across both tracks, even when two tabs submit at once.
    await tx.$queryRaw`SELECT id FROM applicant_accounts WHERE id = ${applicant.id} FOR UPDATE`;
    const prior = await tx.applicantApplication.findFirst({ where: { accountId: applicant.id }, select: { id: true } });
    if (prior) return null;
    return tx.applicantApplication.create({
      data: { accountId: applicant.id, workflowId: loaded.workflow.id, answers: {} },
      select: { id: true },
    });
  });
  redirect(created ? APPLICATIONS_PATH + "/" + created.id : APPLICATIONS_PATH);
}

/** The application, only if it belongs to the signed-in applicant. */
async function ownApplication(applicantId: string, formData: FormData) {
  const id = String(formData.get("applicationId") ?? "");
  if (!id || id.length > 64) return null;
  return db.applicantApplication.findFirst({ where: { id, accountId: applicantId } });
}

export async function saveApplicationDraft(_prev: DraftState, formData: FormData): Promise<DraftState> {
  const applicant = await getApplicant();
  if (!applicant) return { error: "Please sign in again." };
  const limit = await rateLimitShared(`applicant-write:${applicant.id}`, RULES.write);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  const app = await ownApplication(applicant.id, formData);
  if (!app) return { error: "That application was not found." };
  const loaded = await loadPublicWorkflow(await formIdOf(app.workflowId));
  const gate = canEditDraft(app, loaded ? availability(loaded.workflow) : "draft");
  if (!gate.ok) return { error: gate.error };

  if (!loaded) return { error: "This form is unavailable." };
  const files = await prepareFiles(app.id, loaded.definition.sections, formData);
  if (files.error !== undefined) return { error: files.error };
  const saved = await db.$transaction(async tx => {
    const result = await tx.applicantApplication.updateMany({
      where: { id: app.id, accountId: applicant.id, status: "draft", updatedAt: app.updatedAt },
      data: { answers: sanitizeDraft(formData.entries()) },
    });
    if (result.count !== 1) return false;
    await tx.applicantDraftChunk.deleteMany({ where: { applicationId: app.id, question: { notIn: files.keep } } });
    for (const row of files.rows) await tx.applicantDraftChunk.create({ data: row });
    return true;
  }, { timeout: 30000 });
  if (!saved) return { error: "This application changed in another tab. Reload it before saving." };
  revalidatePath(APPLICATIONS_PATH);
  return { ok: "Draft saved, including attached files.", savedFiles: files.savedFiles };
}

async function formIdOf(workflowId: string): Promise<string> {
  const row = await db.competitionWorkflow.findUnique({ where: { id: workflowId }, select: { formId: true } });
  return row?.formId ?? "";
}

/**
 * Final submit. Runs the ordinary public registration (same validation, files,
 * payment details, cap and team number), then ties the resulting team to this
 * application. The application is claimed first so it can only be submitted
 * once, even from two tabs.
 */
export async function submitApplication(prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const applicant = await getApplicant();
  if (!applicant) return { error: "Please sign in again." };

  const app = await ownApplication(applicant.id, formData);
  if (!app) return { error: "That application was not found." };
  const loaded = await loadPublicWorkflow(await formIdOf(app.workflowId));
  if (!loaded) return { error: "This registration form is not available." };

  const gate = canSubmit(app, availability(loaded.workflow));
  if (!gate.ok) return { error: gate.error };

  // The form being registered is the application's own, never one the browser names.
  formData.set("formId", loaded.form.id);

  // The browser cannot supply a second key or claim a different team.
  formData.set("idempotencyKey", createHash("sha256").update("application:" + app.id).digest("hex"));
  const claim = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM applicant_accounts WHERE id = ${applicant.id} FOR UPDATE`;
    const other = await tx.applicantApplication.findFirst({ where: { accountId: applicant.id, id: { not: app.id }, status: { in: ["submitted", "submitting"] } } });
    if (other) return { count: 0 };
    return tx.applicantApplication.updateMany({
    where: {
      id: app.id,
      accountId: applicant.id,
      OR: [{ status: "draft" }, { status: "submitting", claimedAt: { lt: new Date(Date.now() - SUBMIT_CLAIM_STALE_MS) } }],
    },
    data: { status: "submitting", claimedAt: new Date() },
  });
  });
  if (claim.count !== 1) return { error: "This application is already being submitted or has been submitted." };

  let result: RegisterState;
  try {
    await restoreFiles(app.id, formData);
    result = await registerCompetitionTeam(prev, formData);
  } catch (error) {
    await release(app.id, formData);
    throw error;
  }

  if (!result.done) {
    await release(app.id, formData);
    revalidatePath(`${APPLICATIONS_PATH}/${app.id}`);
    return result;
  }

  const key = String(formData.get("idempotencyKey") ?? "");
  const team = await db.competitionTeam.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
  if (!team) throw new Error("Missing registration record");
  await db.$transaction([db.applicantApplication.update({
    where: { id: app.id },
    // The answers now live on the team; the draft copy is not kept.
    data: { status: "submitted", teamId: team?.id ?? null, submittedAt: new Date(), answers: {} },
  }), db.applicantDraftChunk.deleteMany({ where: { applicationId: app.id } })]);
  await audit(null, "applicant.application.submitted", {
    type: "applicant",
    id: applicant.id,
    detail: `Application ${app.id} submitted as ${result.done.teamCode}`,
  });
  revalidatePath(APPLICATIONS_PATH);
  revalidatePath(`${APPLICATIONS_PATH}/${app.id}`);
  redirect(APPLICATIONS_PATH + "?registered=1");
}

/** A failed submit goes back to a draft, keeping what was typed. */
async function release(applicationId: string, formData: FormData): Promise<void> {
  await db.applicantApplication.updateMany({
    where: { id: applicationId, status: "submitting" },
    data: { status: "draft", claimedAt: null, answers: sanitizeDraft(formData.entries()) },
  });
}
