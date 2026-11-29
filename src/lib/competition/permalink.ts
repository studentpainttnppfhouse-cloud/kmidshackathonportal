import "server-only";
import { db } from "@/lib/db";
import { installKeyFor } from "@/lib/competition/install";
import type { Track } from "@/lib/competition/schema";

/**
 * Permanent links: /register/internal and /register/external.
 *
 * These are what goes on posters, slides and QR codes. They never change,
 * because they point at "the installed 2027 form for this track", not at a
 * form id or slug, so renaming or duplicating a form never breaks a printed
 * code.
 */
export function parseTrack(value: string): Track | null {
  return value === "internal" || value === "external" ? value : null;
}

export function permalinkPath(track: Track): string {
  return `/register/${track}`;
}

/** The current public form path for a track, or null if it is not installed. */
export async function formPathFor(track: Track): Promise<string | null> {
  const workflow = await db.competitionWorkflow.findUnique({
    where: { installKey: installKeyFor(track) },
    select: { formId: true },
  });
  if (!workflow) return null;
  const form = await db.form.findUnique({
    where: { id: workflow.formId },
    select: { id: true, slug: true, deletedAt: true },
  });
  if (!form || form.deletedAt) return null;
  return `/f/${form.slug ?? form.id}`;
}
