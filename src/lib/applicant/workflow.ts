import "server-only";
import { getApplicant } from "./session";
import { db } from "@/lib/db";
import { installKeyFor } from "@/lib/competition/install";
import { loadPublicWorkflow } from "@/lib/competition/server";

/** The installed registration form, or null if it is not set up. */
export async function loadTrackWorkflow(track: "external" | "internal") {
  const row = await db.competitionWorkflow.findUnique({
    where: { installKey: installKeyFor(track) },
    select: { formId: true },
  });
  if (!row) return null;
  const loaded = await loadPublicWorkflow(row.formId);
  return loaded && loaded.workflow.track === track ? loaded : null;
}

export async function teamForApplication(id: string) {
  const user = await getApplicant();
  if (!user || !id || id.length > 64) return null;
  const app = await db.applicantApplication.findFirst({
    where: { id, accountId: user.id, status: "submitted" }, select: { teamId: true },
  });
  if (!app?.teamId) return null;
  return db.competitionTeam.findUnique({ where: { id: app.teamId }, include: { submissions: true } });
}
