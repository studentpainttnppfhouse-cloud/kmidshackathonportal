"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isStaffEmailBlocked, STAFF_BLOCK_MESSAGE } from "@/lib/staff-block";
import { audit } from "@/lib/audit";
import {
  activeFailedLogins,
  emailSchema,
  hashCode,
  hashPassword,
  isLockedOut,
  lockoutUntil,
  normalizeEmail,
  passwordSchema,
  shouldLock,
  usernameSchema,
  verifyPassword,
} from "@/lib/auth";
import { createSession, destroyCurrentSession, revokeAllSessions, revokeOtherSessions } from "@/lib/session";
import { safeEqual } from "@/lib/crypto";
import { MAX_FAILED_LOGINS } from "@/lib/constants";
import { RULES, clearRateLimit, clearRateLimitShared, rateLimit, rateLimitShared, retryMessage } from "@/lib/rate-limit";
import { clientIp, displayIp, looksAutomated, userAgent } from "@/lib/request";

export type FormState = { error?: string; ok?: string };

async function requestMeta() {
  return { userAgent: await userAgent(), ip: await displayIp() };
}

/**
 * A bcrypt hash of a password nobody has, compared against when the account
 * does not exist.
 *
 * Without it, a missing account answers in a millisecond and a real account
 * answers in the ~250ms bcrypt takes at cost 12. That difference is a working
 * account-enumeration oracle: an attacker learns exactly which @kmids.ac.th
 * addresses belong to staff, which is the first half of a credential-stuffing
 * run. Burning the same work on a miss removes the signal.
 */
const DUMMY_HASH = "$2a$12$pzB42QwnyAJjW0o91ErmaeGHG6Yz4J5Cq2pGL98MllqEiXh5iVnPm";

async function equalizeTiming(password: string): Promise<void> {
  try {
    await verifyPassword(password, DUMMY_HASH);
  } catch {
    // The comparison is the point, not its result.
  }
}

// ---------------------------------------------------------------------------
// Sign in
// ---------------------------------------------------------------------------

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const ip = await clientIp();

  // Throttle the source before touching the database. Account lockout alone
  // cannot see a password spray across many accounts, and is itself a way to
  // lock a colleague out on purpose.
  const limit = await rateLimitShared(`login:${ip}`, RULES.login);
  // Not audited: one row per refused request would let a flood fill the log.
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  if (looksAutomated(formData)) {
    // Answer exactly like a wrong password: a bot that learns it was detected
    // is a bot that gets rewritten.
    await equalizeTiming("bot");
    return { error: "That email or username and password do not match." };
  }

  // One field takes either the email or the username.
  const identifier = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  let user;
  if (identifier.includes("@")) {
    const parsed = emailSchema.safeParse(identifier);
    if (!parsed.success) {
      return { error: parsed.error.issues[0].message };
    }
    user = await db.user.findUnique({ where: { email: parsed.data } });
  } else {
    const parsed = usernameSchema.safeParse(identifier);
    user = parsed.success ? await db.user.findUnique({ where: { username: parsed.data } }) : null;
  }

  // Same message whether the account is missing, has no password yet, is
  // locked, or the password is wrong, so an attacker learns nothing about who
  // works here. The lockout rule is stated in it so a real person still knows.
  const generic = `That email or username and password do not match. After ${MAX_FAILED_LOGINS} wrong tries an account is locked for 15 minutes.`;

  if (!user || !user.passwordHash || user.deletedAt || !user.isActive) {
    await equalizeTiming(password);
    await audit(user?.id ?? null, "login.failed", {
      result: "failed",
      type: "user",
      id: user?.id,
      detail: !user
        ? // The typed text is not stored: people sometimes type their password
          // into the username box, and the audit log is not a password store.
          "Sign-in failed: no account matches what was typed."
        : !user.passwordHash
          ? "Sign-in failed: the account has no password set yet."
          : "Sign-in failed: the account is suspended or deleted.",
    });
    return { error: generic };
  }

  if (isLockedOut(user)) {
    await equalizeTiming(password);
    await audit(user.id, "login.failed", {
      type: "user",
      id: user.id,
      detail: `Sign-in attempt for ${user.email}`,
      result: "denied",
      reason: "Account is temporarily locked after too many wrong passwords",
    });
    return { error: generic };
  }

  const valid = await verifyPassword(password, user.passwordHash);

  if (!valid) {
    const counted = activeFailedLogins(user);
    const lock = shouldLock(counted);
    await db.user.update({
      where: { id: user.id },
      data: {
        failedLogins: counted + 1,
        lockedUntil: lock ? lockoutUntil() : counted === 0 ? null : user.lockedUntil,
      },
    });
    await audit(user.id, "login.failed", {
      type: "user",
      id: user.id,
      detail: `Sign-in attempt for ${user.email}`,
      result: "failed",
      reason: lock ? "Wrong password — account now locked" : "Wrong password",
    });
    return { error: generic };
  }

  await db.user.update({
    where: { id: user.id },
    data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
  });

  // The per-connection limit is NOT cleared on success. Clearing it let an
  // attacker with one working account reset the counter between guesses at
  // other accounts.

  await createSession(user.id, await requestMeta());
  await audit(user.id, "login.success", { type: "user", id: user.id });

  redirect(user.profileCompletedAt ? "/dashboard" : "/welcome");
}

// ---------------------------------------------------------------------------
// Sign out
// ---------------------------------------------------------------------------

export async function signOut(): Promise<void> {
  await destroyCurrentSession();
  redirect("/login");
}

// ---------------------------------------------------------------------------
// Accept an invite: this is where a password first gets set.
// ---------------------------------------------------------------------------

export async function acceptInvite(_prev: FormState, formData: FormData): Promise<FormState> {
  const ip = await clientIp();

  // Invite codes are 24 random bytes, so guessing one is not realistic — but
  // they are also the only door into the portal, and an unthrottled door is
  // worth throttling whatever the odds.
  const limit = await rateLimitShared(`code:${ip}`, RULES.code);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  if (looksAutomated(formData)) {
    return { error: "This invite link is no longer valid. Ask an admin for a new one." };
  }

  const code = String(formData.get("code") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const name = String(formData.get("name") ?? "").trim();

  if (password !== confirm) return { error: "The two passwords do not match." };

  const pw = passwordSchema.safeParse(password);
  if (!pw.success) return { error: pw.error.issues[0].message };

  if (!name) return { error: "Enter your full name." };
  if (name.length > 120) return { error: "That name is too long." };

  const invite = await db.invite.findUnique({ where: { code } });
  const stale = "This invite link is no longer valid. Ask an admin for a new one.";

  if (!invite || invite.revokedAt || invite.acceptedAt) return { error: stale };
  if (invite.expiresAt.getTime() < Date.now()) {
    return { error: "This invite has expired. Ask an admin for a new one." };
  }
  if (!safeEqual(invite.code, code)) return { error: stale };

  const email = normalizeEmail(invite.email);
  if (await isStaffEmailBlocked(email)) return { error: STAFF_BLOCK_MESSAGE };
  // Re-check the domain here too: an invite row is not a licence to skip it.
  const emailOk = emailSchema.safeParse(email);
  if (!emailOk.success) return { error: "This invite has an invalid email address on it." };

  const existing = await db.user.findUnique({ where: { email } });
  // An invite sets a FIRST password. It must never replace one: otherwise an
  // old invite link that leaked (forwarded chat, screenshot) becomes a way to
  // take over the account later. People with a password use Forgot password.
  if (existing?.passwordHash) {
    return { error: "That address already has an account. Sign in, or use Forgot password." };
  }
  if (existing && (existing.deletedAt || !existing.isActive)) {
    return { error: "This account is suspended. Ask an admin." };
  }

  const passwordHash = await hashPassword(password);

  // Claim the invite first, inside the same transaction as the account write.
  // Two browsers posting the same link at once both pass the checks above;
  // the guarded updateMany lets the database pick one winner, and the loser's
  // transaction writes nothing.
  let user;
  try {
    user = await db.$transaction(async (tx) => {
      const claimed = await tx.invite.updateMany({
        where: { id: invite.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count === 0) throw new Error("stale");

      if (existing) {
        // Re-read inside the transaction: a password set a moment ago wins.
        const updated = await tx.user.updateMany({
          where: { id: existing.id, passwordHash: null },
          data: {
            passwordHash,
            name: existing.name || name,
            tier: invite.tier,
            departmentId: invite.departmentId,
            roleTitle: invite.roleTitle ?? existing.roleTitle,
            failedLogins: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
          },
        });
        if (updated.count === 0) throw new Error("stale");
        return tx.user.findUniqueOrThrow({ where: { id: existing.id } });
      }
      return tx.user.create({
        data: {
          email,
          passwordHash,
          name,
          tier: invite.tier,
          departmentId: invite.departmentId,
          roleTitle: invite.roleTitle,
          lastLoginAt: new Date(),
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "stale") return { error: stale };
    const code = (error as { code?: string }).code;
    if (code === "P2002") return { error: "That address already has an account. Sign in, or use Forgot password." };
    throw error;
  }

  // Any session that existed for a pre-created account belonged to nobody.
  await revokeAllSessions(user.id);

  await clearRateLimitShared(`code:${ip}`);

  await createSession(user.id, await requestMeta());
  await audit(user.id, "invite.accepted", { type: "user", id: user.id });

  redirect("/welcome");
}

// ---------------------------------------------------------------------------
// Using a password reset link, whether an admin issued it or it was emailed
// through Resend by the public Forgot password form.
// ---------------------------------------------------------------------------

export async function usePasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const ip = await clientIp();

  const limit = await rateLimitShared(`code:${ip}`, RULES.code);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  if (looksAutomated(formData)) {
    return { error: "This reset link is no longer valid. Ask an admin for a new one." };
  }

  const code = String(formData.get("code") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (password !== confirm) return { error: "The two new passwords do not match." };

  const pw = passwordSchema.safeParse(password);
  if (!pw.success) return { error: pw.error.issues[0].message };

  const stale = "This reset link is no longer valid. Ask an admin for a new one.";
  const reset = code ? await db.passwordReset.findUnique({ where: { code: hashCode(code) } }) : null;
  if (!reset || reset.usedAt || reset.expiresAt.getTime() < Date.now()) {
    await audit(reset?.userId ?? null, "password.reset.failed", {
      result: "failed",
      type: "user",
      id: reset?.userId,
      detail: !reset
        ? "Someone tried a reset link that does not exist."
        : reset.usedAt
          ? "Someone tried a reset link that was already used or replaced."
          : "Someone tried an expired reset link.",
    });
    return { error: stale };
  }
  if (!safeEqual(reset.code, hashCode(code))) return { error: stale };

  const target = await db.user.findUnique({
    where: { id: reset.userId },
    select: { isActive: true, deletedAt: true },
  });
  // A suspended account stays suspended: a reset link is not a way back in.
  if (!target || target.deletedAt || !target.isActive) return { error: stale };

  // Burn the code before setting the password, and only proceed if this call
  // is the one that burned it. A reset link that two tabs can spend twice is a
  // reset link an attacker can race.
  const spent = await db.passwordReset.updateMany({
    where: { id: reset.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (spent.count === 0) return { error: stale };

  const passwordHash = await hashPassword(password);

  await db.user.update({
    where: { id: reset.userId },
    data: { passwordHash, failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
  });

  // A reset means the old password is untrusted; every existing session for
  // that account goes with it.
  await revokeAllSessions(reset.userId);
  // Passkeys are kept: they are a separate credential the person registered
  // on their own device, and a password reset does not mean they leaked. The
  // email to the account says a reset happened, and passkeys can be removed
  // from the profile page.

  await clearRateLimitShared(`code:${ip}`);

  await createSession(reset.userId, await requestMeta());
  await audit(reset.userId, "password.reset.used", {
    type: "user",
    id: reset.userId,
    detail: "Set a new password with a reset link; other sessions were signed out.",
  });

  redirect("/dashboard");
}

// ---------------------------------------------------------------------------
// Change your own password (keeps this device, signs out the others).
// ---------------------------------------------------------------------------

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const { getViewer } = await import("@/lib/session");
  const viewer = await getViewer();
  if (!viewer) return { error: "You are signed out. Sign in again." };

  // The current-password field makes this a brute-force target too, and the
  // account lockout deliberately does not apply to a signed-in session.
  const limit = rateLimit(`password:${viewer.id}`, RULES.login);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (next !== confirm) return { error: "The two new passwords do not match." };

  const pw = passwordSchema.safeParse(next);
  if (!pw.success) return { error: pw.error.issues[0].message };

  if (!viewer.passwordHash || !(await verifyPassword(current, viewer.passwordHash))) {
    await audit(viewer.id, "password.change.failed", {
      type: "user",
      id: viewer.id,
      detail: "Tried to change password",
      result: "failed",
      reason: "Current password was wrong",
    });
    return { error: "Your current password is not right." };
  }

  if (await verifyPassword(next, viewer.passwordHash)) {
    return { error: "That is the password you already have. Pick a different one." };
  }

  await db.user.update({
    where: { id: viewer.id },
    data: { passwordHash: await hashPassword(next) },
  });

  // Someone who knew the old password may have signed in elsewhere.
  await revokeOtherSessions(viewer.id);

  clearRateLimit(`password:${viewer.id}`);
  await audit(viewer.id, "password.changed", {
    type: "user",
    id: viewer.id,
    detail: "Changed password; other devices were signed out.",
  });
  return { ok: "Password changed. Your other devices were signed out." };
}
