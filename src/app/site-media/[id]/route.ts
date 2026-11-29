import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { CHUNK_BYTES } from "@/lib/attachments";
import { getViewer } from "@/lib/session";
import { canWebsite } from "@/lib/policy";
import { loadPublished } from "@/lib/site/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Only these are ever served as themselves. No SVG: it can carry script. */
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);

/**
 * Pictures on the public event website, served without a login.
 *
 * This is the one place the portal hands stored bytes to anybody. It stays safe
 * by being narrow: it only serves attachments whose parent type is
 * `site_image`, never deleted, and only as one of five raster image types. The
 * stored type is checked again here, so a row that somehow held anything else
 * is a 404. The response carries `nosniff` and a sandboxed, empty CSP.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) return new NextResponse("Not found", { status: 404 });

  const attachment = await db.attachment.findUnique({
    where: { id },
    select: { id: true, parentType: true, mimeType: true, size: true, storage: true, deletedAt: true },
  });

  if (
    !attachment ||
    attachment.deletedAt ||
    attachment.parentType !== "site_image" ||
    attachment.storage !== "db" ||
    !IMAGE_TYPES.has(attachment.mimeType)
  ) {
    return new NextResponse("Not found", { status: 404 });
  }

  // A picture the live page does not use is still a draft. Only website staff
  // may see it, and nobody may cache it publicly.
  const published = await loadPublished();
  const isLive = published != null && JSON.stringify(published).includes(`"imageId":${JSON.stringify(id)}`);
  if (!isLive) {
    const viewer = await getViewer();
    if (!viewer || !canWebsite(viewer, "view")) return new NextResponse("Not found", { status: 404 });
  }

  const lastChunk = attachment.size === 0 ? -1 : Math.floor((attachment.size - 1) / CHUNK_BYTES);
  let idx = 0;

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (idx > lastChunk) {
        controller.close();
        return;
      }
      const current = idx;
      idx += 1;
      const chunk = await db.attachmentChunk.findUnique({
        where: { attachmentId_idx: { attachmentId: attachment.id, idx: current } },
        select: { bytes: true },
      });
      if (!chunk) {
        controller.error(new Error("image chunk missing"));
        return;
      }
      controller.enqueue(new Uint8Array(chunk.bytes));
    },
  });

  return new NextResponse(body, {
    status: 200,
    headers: {
      "content-type": attachment.mimeType,
      "content-length": String(attachment.size),
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": isLive ? "public, max-age=31536000, immutable" : "private, no-store",
    },
  });
}
