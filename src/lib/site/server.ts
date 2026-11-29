import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_CONTENT, SITE_SLUG, parseContent, type LibraryImage, type SiteContent } from "@/lib/site/content";

export type SiteState = {
  draft: SiteContent;
  published: SiteContent | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
  /** True when the saved draft differs from what is live. */
  unpublished: boolean;
};

/** What visitors see: the published copy, or null when nothing is live yet. */
export async function loadPublished(): Promise<SiteContent | null> {
  try {
    const row = await db.sitePage.findUnique({
      where: { slug: SITE_SLUG },
      select: { published: true },
    });
    if (!row || row.published == null) return null;
    return parseContent(row.published);
  } catch {
    // A database hiccup should show the holding page, not an error page.
    return null;
  }
}

/** The editor's view. A page that was never saved starts from the first draft. */
export async function loadSiteState(): Promise<SiteState> {
  const row = await db.sitePage.findUnique({ where: { slug: SITE_SLUG } });
  const draft = row ? parseContent(row.draft) : structuredClone(DEFAULT_CONTENT);
  const published = row?.published != null ? parseContent(row.published) : null;
  return {
    draft,
    published,
    publishedAt: row?.publishedAt ?? null,
    updatedAt: row?.updatedAt ?? null,
    unpublished: published === null ? true : JSON.stringify(draft) !== JSON.stringify(published),
  };
}

/** Pictures already uploaded for the site, newest first, for the picker. */
export async function listSiteImages(): Promise<LibraryImage[]> {
  const rows = await db.attachment.findMany({
    where: { parentType: "site_image", parentId: SITE_SLUG, deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: { id: true, name: true },
  });
  return rows;
}
