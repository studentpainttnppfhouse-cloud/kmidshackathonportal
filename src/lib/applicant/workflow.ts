import "server-only";
import { db } from "@/lib/db";
import { installKeyFor } from "@/lib/competition/install";
import { loadPublicWorkflow } from "@/lib/competition/server";

/** The installed external-track registration form, or null if it is not set up. */
export async function loadExternalWorkflow() {
  const row = await db.competitionWorkflow.findUnique({
    where: { installKey: installKeyFor("external") },
    select: { formId: true },
  });
  if (!row) return null;
  const loaded = await loadPublicWorkflow(row.formId);
  return loaded && loaded.workflow.track === "external" ? loaded : null;
}
