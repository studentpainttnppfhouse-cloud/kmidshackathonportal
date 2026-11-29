import { NextResponse } from "next/server";
import { qrMatrix } from "@/lib/qr";
import { appOrigin } from "@/lib/request";

export const dynamic = "force-dynamic";

/**
 * A printable QR code for the public homepage, as an SVG. Vector, so it prints
 * sharp at poster size. It encodes only the public "/" URL, so the route needs
 * no sign-in. `qrMatrix` already includes the 4-module quiet zone, and the
 * white background is painted explicitly so it scans on a coloured board.
 */
export async function GET(request: Request) {
  const matrix = qrMatrix(`${await appOrigin()}/`);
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
      ...(download ? { "content-disposition": 'attachment; filename="kmids-hackathon-2027-homepage-qr.svg"' } : {}),
    },
  });
}
