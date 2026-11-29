import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/authorize";
import { canWebsite } from "@/lib/policy";
import { loadSiteState } from "@/lib/site/server";
import { SiteView } from "@/components/site/site-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { absolute: "Draft preview" },
  robots: { index: false, follow: false },
};

/**
 * The draft, drawn by the same component as the live page. It lives outside the
 * staff shell so it looks exactly as a visitor would see it, and it checks the
 * viewer itself because nothing above it does.
 */
export default async function WebsitePreviewPage() {
  const viewer = await requireViewer();
  if (!canWebsite(viewer, "view")) notFound();
  const { draft } = await loadSiteState();
  return <SiteView content={draft} preview />;
}
