import { NextResponse } from "next/server";
import { qrMatrix } from "@/lib/qr";
import { appOrigin } from "@/lib/request";
import { parseTrack, permalinkPath } from "@/lib/competition/permalink";

export const dynamic = "force-dynamic";

/**
 * The QR code for a permanent link, as a downloadable SVG. Vector, so it
 * prints sharp at poster size. It encodes /register/<track>, which never
 * changes, so a printed code keeps working.
 */
export async function GET(request: Request, { params }: { params: Promise<{ track: string }> }) {
  const { track: raw } = await params;
  const track = parseTrack(raw);
  if (!track) return new NextResponse("Not found", { status: 404 });

  const url = `${await appOrigin()}${permalinkPath(track)}`;
  const matrix = qrMatrix(url);
  if (!matrix) return new NextResponse("Not found", { status: 404 });

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${matrix.size} ${matrix.size}" width="1024" height="1024" shape-rendering="crispEdges">` +
    `<rect width="${matrix.size}" height="${matrix.size}" fill="#ffffff"/>` +
    `<path d="${matrix.path}" fill="#000000"/></svg>`;

  const download = new URL(request.url).searchParams.get("download") === "1";
  return new NextResponse(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
      ...(download ? { "content-disposition": `attachment; filename="kmids-hackathon-2027-${track}-qr.svg"` } : {}),
    },
  });
}
