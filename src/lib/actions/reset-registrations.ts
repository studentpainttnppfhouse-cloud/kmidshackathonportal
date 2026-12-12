"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireViewer, isOwner } from "@/lib/authorize";
import type { FormState } from "@/lib/actions/auth";

/** The word the Owner has to type before anything is deleted. */
const RESET_CONFIRM_WORD = "RESET";

const TEAM_FILE_TYPES = ["competition_team", "competition_identity", "competition_submission"];

/**
 * Clears every internal and external team registration and restarts team
 * numbers. Applicant accounts, the forms and their settings, judges and the
 * rubric are kept. Owner only, and only after the confirmation word is typed.
 *
 * Runs as separate steps rather than one transaction: the file chunks can be
 * large, and TiDB caps transaction size. Each step is safe to run again, so a
 * failure part-way through is fixed by pressing the button again.
 */
export async function resetAllRegistrations(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  if (!isOwner(viewer)) return { error: "Only the Owner can reset registrations." };
  if (String(formData.get("confirm") ?? "").trim() !== RESET_CONFIRM_WORD) {
    return { error: `Type ${RESET_CONFIRM_WORD} to confirm.` };
  }

  const before = await db.competitionTeam.count();

  // Uploaded files: member IDs, payment slips, project files.
  const files = await db.attachment.findMany({
    where: { parentType: { in: TEAM_FILE_TYPES } },
    select: { id: true },
  });
  const fileIds = files.map((f) => f.id);
  for (let i = 0; i < fileIds.length; i += 200) {
    const batch = fileIds.slice(i, i + 200);
    await db.attachmentChunk.deleteMany({ where: { attachmentId: { in: batch } } });
    await db.attachment.deleteMany({ where: { id: { in: batch } } });
  }

  await db.competitionScore.deleteMany({});
  await db.competitionSubmission.deleteMany({});
  await db.applicantDraftChunk.deleteMany({});
  await db.applicantApplication.deleteMany({});
  await db.emailThread.updateMany({ where: { teamId: { not: null } }, data: { teamId: null } });
  await db.competitionTeam.deleteMany({});
  await db.competitionCounter.updateMany({ data: { next: 0 } });

  await audit(viewer.id, "competition.registrations_reset", {
    type: "competition",
    id: "all",
    detail: `Deleted ${before} teams and ${fileIds.length} files; team numbers restarted`,
  });

  revalidatePath("/admin");
  revalidatePath("/forms");
  return { ok: `Done. ${before} teams and ${fileIds.length} files deleted. Team numbers start again from 1.` };
}
