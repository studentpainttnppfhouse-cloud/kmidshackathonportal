/**
 * Pure rules for competition applicant accounts. No database, no cookies, so
 * every decision here can be tested directly.
 *
 * Applicants are outsiders. They have their own tables and their own cookie,
 * and nothing in this file knows what a staff `Viewer` is.
 */

/** The applicant cookie. Deliberately not the staff cookie (`hs_session`). */
export const APPLICANT_COOKIE = "kh_applicant";
export const STAFF_COOKIE = "hs_session";

export const APPLICANT_SESSION_DAYS = 30;
export const APPLICANT_RESET_MINUTES = 60;
export const MAX_APPLICATIONS_PER_ACCOUNT = 5;
/** A submit attempt that has not finished after this long may be retried. */
export const SUBMIT_CLAIM_STALE_MS = 5 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

export function applicantSessionExpiry(now = Date.now()): Date {
  return new Date(now + APPLICANT_SESSION_DAYS * DAY_MS);
}

/** Whether a stored applicant session row still counts. */
export function applicantSessionUsable(
  session: { expiresAt: Date; revokedAt: Date | null } | null,
  now = Date.now(),
): boolean {
  if (!session) return false;
  if (session.revokedAt) return false;
  return session.expiresAt.getTime() > now;
}

// ---------------------------------------------------------------------------
// The access guard
// ---------------------------------------------------------------------------

/**
 * Which kind of person a request is, from the cookies it carries.
 *
 * Only the staff cookie can make a request "staff", and only after the staff
 * session table says so (see `getViewer`). An applicant cookie on its own is
 * never staff, whatever its value, and a staff cookie is never an applicant.
 * The (app) layout and every staff API route go through `getViewer`, which
 * reads the staff cookie only.
 */
export type CookieKind = "staff" | "applicant" | "none";

export function cookieKind(cookieNames: string[]): CookieKind {
  if (cookieNames.includes(STAFF_COOKIE)) return "staff";
  if (cookieNames.includes(APPLICANT_COOKIE)) return "applicant";
  return "none";
}

/** Where /applications sends people who are not signed in as an applicant. */
export const APPLICANT_LOGIN_PATH = "/applicant/login";
export const APPLICATIONS_PATH = "/applications";

/** Paths an applicant session is meant for. Everything else is staff or public. */
export function isApplicantPath(pathname: string): boolean {
  return (
    pathname === APPLICATIONS_PATH ||
    pathname.startsWith(`${APPLICATIONS_PATH}/`) ||
    pathname === "/applicant" ||
    pathname.startsWith("/applicant/")
  );
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

export const DRAFT_LIMITS = { maxKeys: 400, maxValueChars: 20_000, maxTotalChars: 200_000 } as const;

const FIELD_KEY = /^c_[A-Za-z0-9_.:-]{1,100}$/;

export type DraftAnswers = Record<string, string>;

/**
 * Keeps only the typed text answers of a form post: fields named c_<id>, with
 * string values. Files are dropped, so a draft never holds an uploaded
 * document, and anything else in the post (honeypot, ids) is ignored.
 */
export function sanitizeDraft(entries: Iterable<[string, unknown]>): DraftAnswers {
  const out: DraftAnswers = {};
  let total = 0;
  let keys = 0;
  for (const [key, value] of entries) {
    if (typeof value !== "string") continue;
    if (!FIELD_KEY.test(key)) continue;
    if (Object.prototype.hasOwnProperty.call(out, key)) continue;
    const clipped = value.slice(0, DRAFT_LIMITS.maxValueChars);
    if (clipped === "") continue;
    if (keys >= DRAFT_LIMITS.maxKeys || total + clipped.length > DRAFT_LIMITS.maxTotalChars) break;
    out[key] = clipped;
    total += clipped.length;
    keys += 1;
  }
  return out;
}

/** Reads back what was stored, defensively: the column is untyped JSON. */
export function parseDraft(value: unknown): DraftAnswers {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return sanitizeDraft(Object.entries(value as Record<string, unknown>));
}

// ---------------------------------------------------------------------------
// Draft and submit gates
// ---------------------------------------------------------------------------

/** Mirrors `Availability` in competition/server.ts, kept here to stay pure. */
export type FormState = "draft" | "not_yet_open" | "open" | "closed";

export type ApplicationStatus = "draft" | "submitting" | "submitted";

export type Gate = { ok: true } | { ok: false; error: string };

const closedMessage: Record<Exclude<FormState, "open">, string> = {
  draft: "This registration form is not available.",
  not_yet_open: "Registration is not open yet. You can start your application when it opens.",
  closed: "Registration has closed.",
};

/**
 * Drafts can be started, saved and edited only while registration is open.
 *
 * Before opening the public form deliberately shows no questions at all (the
 * questions are not released), so a draft before opening would either expose
 * them early or save answers to questions nobody has seen. The accounts
 * themselves can be created at any time.
 */
export function canEditDraft(
  app: { status: string; claimedAt?: Date | null },
  formState: FormState,
  now = Date.now(),
): Gate {
  if (formState !== "open") return { ok: false, error: closedMessage[formState] };
  if (app.status === "submitted") return { ok: false, error: "This application has been submitted and can no longer be changed." };
  if (app.status === "submitting" && !claimIsStale(app.claimedAt ?? null, now)) {
    return { ok: false, error: "This application is being submitted. Please wait a moment." };
  }
  return { ok: true };
}

/** Final submit: same rules as editing (open, still a draft). */
export function canSubmit(
  app: { status: string; claimedAt?: Date | null },
  formState: FormState,
  now = Date.now(),
): Gate {
  return canEditDraft(app, formState, now);
}

export function claimIsStale(claimedAt: Date | null, now = Date.now()): boolean {
  return claimedAt === null || now - claimedAt.getTime() > SUBMIT_CLAIM_STALE_MS;
}

/** May this account start another application? */
export function canStartApplication(existing: number, formState: FormState): Gate {
  if (formState !== "open") return { ok: false, error: closedMessage[formState] };
  if (existing >= MAX_APPLICATIONS_PER_ACCOUNT) {
    return { ok: false, error: `An account can hold up to ${MAX_APPLICATIONS_PER_ACCOUNT} applications.` };
  }
  return { ok: true };
}

export function statusLabel(status: string): string {
  if (status === "submitted") return "Submitted";
  if (status === "submitting") return "Submitting";
  return "Draft";
}
