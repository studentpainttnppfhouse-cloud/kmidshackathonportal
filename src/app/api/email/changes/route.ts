import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/session";
import { canEmail } from "@/lib/policy";
import { loadChanges } from "@/lib/email/queries";
import { parseSince } from "@/lib/email/view";

export const dynamic = "force-dynamic";

/** What changed in the Email workspace since a time. Metadata only. */
export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  if (!canEmail(viewer, "view")) return new NextResponse(null, { status: 404 });
  const since = parseSince(request.nextUrl.searchParams.get("since"));
  const changes = await loadChanges(since);
  return NextResponse.json(changes, { headers: { "cache-control": "private, no-store" } });
}
