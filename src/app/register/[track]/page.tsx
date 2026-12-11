import { notFound, redirect } from "next/navigation";
import { formPathFor, parseTrack } from "@/lib/competition/permalink";
import { GATE_PATH } from "@/lib/competition/kmids-gate";

export const dynamic = "force-dynamic";

/** /register/internal and /register/external: the permanent links. */
export default async function RegisterTrackPage({ params }: { params: Promise<{ track: string }> }) {
  const { track: raw } = await params;
  const track = parseTrack(raw);
  if (!track) notFound();
  // Internal goes through the two KMIDS questions first. Printed QR codes for
  // /register/internal keep working and land on the questions.
  if (track === "internal") redirect(GATE_PATH);
  const path = await formPathFor(track);
  if (!path) notFound();
  redirect(path);
}
