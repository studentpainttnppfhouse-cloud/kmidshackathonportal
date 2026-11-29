import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/authorize";
import { canWebsite } from "@/lib/policy";
import { listSiteImages, loadSiteState } from "@/lib/site/server";
import { PageHeader } from "@/components/ui";
import { SiteEditor } from "@/components/site/site-editor";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Website" };
export const dynamic = "force-dynamic";

export default async function WebsitePage() {
  await guardPage();
  const viewer = await requireViewer();
  if (!canWebsite(viewer, "view")) notFound();

  const [state, library] = await Promise.all([loadSiteState(), listSiteImages()]);
  const canEdit = canWebsite(viewer, "edit");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Public site"
        title="Event website"
        subtitle="Edit the public page for MedTech & Digital Health. Save a draft, preview it, then an admin publishes it."
      />
      {canEdit ? (
        <SiteEditor
          initial={state.draft}
          initialPublished={state.published}
          publishedAt={state.publishedAt?.toISOString() ?? null}
          updatedAt={state.updatedAt?.toISOString() ?? null}
          library={library}
          canPublish={canWebsite(viewer, "publish")}
        />
      ) : (
        <p className="hs-card p-4 text-sm text-muted">
          You can look at the website here, but your page access does not let you change it.
        </p>
      )}
    </div>
  );
}
