import { NextResponse } from "next/server";
import { getViewer } from "@/lib/session";
import { audit } from "@/lib/audit";
import { canSeeJudgingResults } from "@/lib/policy";
import { JUDGING_YEAR, buildJudgingCsv } from "@/lib/competition/judging";
import { loadResults } from "@/lib/competition/judging-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Judging results as CSV, for heads and above. Everyone else gets a 404. */
export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return new NextResponse("Not found", { status: 404 });

  const raw = new URL(request.url).searchParams.get("year");
  const year = raw ? Number(raw) : JUDGING_YEAR;
  if (!canSeeJudgingResults(viewer) || year !== JUDGING_YEAR) {
    await audit(viewer.id, "judging.export_denied", { type: "competition", detail: "Denied exporting judging results" });
    return new NextResponse("Not found", { status: 404 });
  }

  const results = await loadResults(year);
  const csv = buildJudgingCsv(
    results.rubric,
    results.judges.map((j) => ({ id: j.id, name: j.name })),
    results.entries,
  );
  await audit(viewer.id, "judging.exported", {
    type: "competition",
    detail: `Exported ${results.entries.length} judged entries for ${year}`,
  });
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="hackathon-${year}-judging-results.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
