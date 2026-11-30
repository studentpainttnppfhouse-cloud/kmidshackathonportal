import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/lib/db";
import { generateToken, hashToken } from "@/lib/session";
import {
  APPLICANT_COOKIE,
  APPLICANT_SESSION_DAYS,
  applicantSessionExpiry,
  applicantSessionUsable,
} from "@/lib/applicant/rules";

/**
 * Applicant sign-in, kept apart from staff sign-in.
 *
 * Same idea as the staff session (an opaque random token in a cookie, only its
 * SHA-256 stored), but a different cookie, different tables and a different
 * result type. `getApplicant()` can only ever return an applicant account; it
 * never produces a staff viewer, and the staff lookup never reads this cookie.
 */

export type Applicant = { id: string; email: string; name: string };

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: APPLICANT_SESSION_DAYS * 24 * 60 * 60,
  };
}

export async function createApplicantSession(accountId: string): Promise<void> {
  const jar = await cookies();
  // Signing in replaces any session this browser already held.
  const previous = jar.get(APPLICANT_COOKIE)?.value;
  if (previous) {
    await db.applicantSession.updateMany({
      where: { tokenHash: hashToken(previous), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  const token = generateToken();
  await db.applicantSession.create({
    data: { accountId, tokenHash: hashToken(token), expiresAt: applicantSessionExpiry() },
  });
  jar.set(APPLICANT_COOKIE, token, cookieOptions());
}

/** The signed-in applicant, or null. Cached for the length of one request. */
export const getApplicant = cache(async (): Promise<Applicant | null> => {
  const jar = await cookies();
  const token = jar.get(APPLICANT_COOKIE)?.value;
  if (!token) return null;
  const session = await db.applicantSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { account: { select: { id: true, email: true, name: true } } },
  });
  if (!session || !applicantSessionUsable(session)) return null;
  return session.account;
});

export async function destroyApplicantSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(APPLICANT_COOKIE)?.value;
  if (token) {
    await db.applicantSession.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  jar.set(APPLICANT_COOKIE, "", { ...cookieOptions(), maxAge: 0 });
}

export async function revokeApplicantSessions(accountId: string): Promise<void> {
  await db.applicantSession.updateMany({
    where: { accountId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
