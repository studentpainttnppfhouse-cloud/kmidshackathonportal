/**
 * Emailing a password reset link, with the database and the mailer passed in
 * so the failure handling can be tested without either.
 *
 * The new code is stored first (the email needs it), but the user's earlier
 * active codes are only voided once the email has actually gone out. If the
 * send fails, the new code is deleted and nothing else changes, so a retry
 * issues a fresh one. Neither the code nor the email body is ever logged.
 */
export type ResetDeps = {
  createCode(): Promise<{ id: string }>;
  voidOtherCodes(keepId: string): Promise<void>;
  deleteCode(id: string): Promise<void>;
  send(): Promise<boolean>;
  audit(action: string, result: "success" | "failed", detail: string): Promise<void>;
};

export async function deliverReset(userId: string, deps: ResetDeps): Promise<boolean> {
  const reset = await deps.createCode();
  let sent = false;
  try {
    sent = await deps.send();
  } catch {
    sent = false;
  }
  if (!sent) {
    await deps.deleteCode(reset.id);
    console.error(`[recovery] Reset email could not be sent for user ${userId}. The new reset code was discarded.`);
    await deps.audit("recovery_email_failed", "failed", "The reset email could not be sent. The reset code was discarded.");
    return false;
  }
  await deps.voidOtherCodes(reset.id);
  await deps.audit("password.reset.emailed", "success", "A password reset link was emailed to the account holder.");
  return true;
}
