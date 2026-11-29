"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireViewer } from "@/lib/authorize";
import { canWebsite, type Viewer, type WebsiteOp } from "@/lib/policy";
import { rateLimit, retryMessage, RULES } from "@/lib/rate-limit";
import { CHUNK_BYTES, formatBytes, safeFileName } from "@/lib/attachments";
import { sniffImage } from "@/lib/site/images";
import {
  SITE_IMAGE_MAX_BYTES,
  SITE_PATH,
  SITE_SLUG,
  missingAlt,
  parseContent,
  validateContent,
  type SiteContent,
} from "@/lib/site/content";

/**
 * The website editor's actions. Every one re-checks `canWebsite` itself: a
 * hidden button is not a permission.
 */

export type SiteState = { ok?: string; error?: string; savedAt?: string; content?: SiteContent };
export type UploadState = { ok?: true; error?: string; id?: string; name?: string };

const MAX_JSON_BYTES = 400_000;

async function guard(
  op: WebsiteOp,
  rule: keyof typeof RULES = "write",
): Promise<{ viewer: Viewer } | { error: string }> {
  const viewer = await requireViewer();
  if (!canWebsite(viewer, op)) {
    await audit(viewer.id, "website.denied", {
      type: "site_page",
      id: SITE_SLUG,
      detail: `Tried to ${op} the website without permission`,
      result: "denied",
    });
    return { error: "You do not have permission to do that." };
  }
  const limit = rateLimit(`website-${rule}:${viewer.id}`, RULES[rule]);
  if (!limit.ok) return { error: retryMessage(limit.retryAfter) };
  return { viewer };
}

function refresh() {
  revalidatePath(SITE_PATH);
  revalidatePath("/website");
}

export async function saveSiteDraft(json: string): Promise<SiteState> {
  const g = await guard("edit");
  if ("error" in g) return g;
  if (typeof json !== "string" || json.length > MAX_JSON_BYTES) {
    return { error: "That page is too large to save." };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { error: "The page could not be read. Reload and try again." };
  }
  const checked = validateContent(raw);
  if (!checked.ok) return { error: `Not saved. ${checked.error}` };

  const data = checked.content as unknown as Prisma.InputJsonValue;
  const row = await db.sitePage.upsert({
    where: { slug: SITE_SLUG },
    create: { slug: SITE_SLUG, draft: data, updatedById: g.viewer.id },
    update: { draft: data, updatedById: g.viewer.id },
    select: { updatedAt: true },
  });
  await audit(g.viewer.id, "website.draft_saved", {
    type: "site_page",
    id: SITE_SLUG,
    detail: "Saved the website draft",
  });
  refresh();
  return { ok: "Draft saved.", savedAt: row.updatedAt.toISOString() };
}

export async function publishSite(): Promise<SiteState> {
  const g = await guard("publish");
  if ("error" in g) return g;

  const row = await db.sitePage.findUnique({ where: { slug: SITE_SLUG } });
  if (!row) return { error: "Save the draft first." };
  const content = parseContent(row.draft);

  const lacking = missingAlt(content);
  if (lacking.length > 0) {
    return { error: `Add alt text for these pictures first: ${lacking.join(", ")}.` };
  }

  const data = content as unknown as Prisma.InputJsonValue;
  const now = new Date();
  await db.sitePage.update({
    where: { slug: SITE_SLUG },
    data: { published: data, publishedAt: now, publishedById: g.viewer.id },
  });
  await audit(g.viewer.id, "website.published", {
    type: "site_page",
    id: SITE_SLUG,
    detail: "Published the website",
  });
  refresh();
  return { ok: "Published. The live page is up to date.", savedAt: now.toISOString() };
}

export async function revertSiteDraft(): Promise<SiteState> {
  const g = await guard("edit");
  if ("error" in g) return g;

  const row = await db.sitePage.findUnique({ where: { slug: SITE_SLUG } });
  if (!row || row.published == null) return { error: "Nothing is published yet, so there is nothing to go back to." };

  await db.sitePage.update({
    where: { slug: SITE_SLUG },
    data: { draft: row.published as Prisma.InputJsonValue, updatedById: g.viewer.id },
  });
  await audit(g.viewer.id, "website.draft_reverted", {
    type: "site_page",
    id: SITE_SLUG,
    detail: "Reset the draft to the published page",
  });
  refresh();
  return { ok: "Draft reset to the published page.", content: parseContent(row.published) };
}

// ---------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------

export async function uploadSiteImage(formData: FormData): Promise<UploadState> {
  const g = await guard("edit", "write");
  if ("error" in g) return g;

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a picture first." };
  if (file.size > SITE_IMAGE_MAX_BYTES) {
    return { error: `That picture is ${formatBytes(file.size)}. The limit is ${formatBytes(SITE_IMAGE_MAX_BYTES)}.` };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) return { error: "Use a PNG, JPG, WebP, GIF or AVIF picture. SVG is not allowed." };

  const stem = safeFileName(file.name).replace(/\.[^.]*$/, "").slice(0, 80) || "image";
  const name = `${stem}.${kind.ext}`;

  const attachment = await db.attachment.create({
    data: {
      parentType: "site_image",
      parentId: SITE_SLUG,
      name,
      mimeType: kind.mime,
      size: bytes.byteLength,
      checksum: createHash("sha256").update(bytes).digest("hex"),
      storage: "db",
      departmentId: null,
      uploadedById: g.viewer.id,
    },
    select: { id: true },
  });
  for (let offset = 0, idx = 0; offset < bytes.byteLength; offset += CHUNK_BYTES, idx += 1) {
    await db.attachmentChunk.create({
      data: {
        attachmentId: attachment.id,
        idx,
        bytes: bytes.subarray(offset, Math.min(offset + CHUNK_BYTES, bytes.byteLength)),
      },
    });
  }
  await audit(g.viewer.id, "attachment.uploaded", {
    type: "site_image",
    id: attachment.id,
    detail: `Website picture ${name} (${formatBytes(bytes.byteLength)})`,
  });
  return { ok: true, id: attachment.id, name };
}
