import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { availability, loadPublicWorkflow } from "@/lib/competition/server";
import { InfoPage } from "@/components/competition-public";

export const metadata: Metadata = { title: "Privacy notice · KMIDS Hackathon 2027" };
export const dynamic = "force-dynamic";

/** The privacy notice on its own page. Public once the form is published; a draft has no page. */
export default async function PrivacyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await loadPublicWorkflow(id);
  if (!loaded || availability(loaded.workflow) === "draft") notFound();
  const { form, definition, settings } = loaded;
  if (!settings.privacyContent && !settings.privacyUrl) notFound();
  return (
    <InfoPage
      formId={form.id}
      eyebrow={definition.title}
      title="Privacy notice"
      content={settings.privacyContent}
      url={settings.privacyUrl}
    />
  );
}
