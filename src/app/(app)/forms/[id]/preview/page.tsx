import type { Metadata } from "next";
import { CompetitionTabs } from "@/components/competition-register";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/authorize";
import { canCompetition } from "@/lib/policy";
import { MAX_UPLOAD_BYTES } from "@/lib/attachments";
import { loadWorkflow } from "@/lib/competition/server";
import { previewOnly } from "@/lib/actions/competition-admin";
import { CompetitionForm } from "@/components/competition-form";
import { InfoButtons } from "@/components/competition-info";
import { EventLinks, Markdown, buildInfoDocs } from "@/components/competition-public";
import { Banner } from "@/components/ui";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Preview" };
export const dynamic = "force-dynamic";

/**
 * Staff see a draft exactly as participants will, inside the portal. Every
 * submit button here goes to an action that saves nothing.
 */
export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  await guardPage();
  const viewer = await requireViewer();
  const { id } = await params;
  const loaded = await loadWorkflow(id);
  if (!loaded || !canCompetition(viewer, "view")) notFound();
  const { form, definition, settings, workflow } = loaded;
  // In the preview, the "open as a page" links work only after publishing.
  const info = buildInfoDocs(form.id, settings, workflow.track);
  const sample = { code: `${workflow.track}01`, name: "Sample Team", roster: ["Member One", "Member Two"] };

  return (
    <div className="hs-enter space-y-5">
      <CompetitionTabs formId={form.id} title={form.title} active="preview" mayEdit={canCompetition(viewer, "edit")} />
      <Banner tone="warn">Staff preview. Nothing you submit here is saved.</Banner>

      <div className="hs-card mx-auto max-w-4xl p-5 sm:p-8">
        <h1 className="text-2xl font-bold text-ink">{definition.title}</h1>
        <Markdown source={definition.intro} className="mt-4" />
        <div className="mt-4 space-y-2">
          <InfoButtons info={info} show={["rules", "privacy"]} />
          <EventLinks settings={settings} />
        </div>
        <div className="mt-8">
          <CompetitionForm
            mode="register"
            formId={form.id}
            sections={definition.sections}
            maxBytes={MAX_UPLOAD_BYTES}
            submitLabel={definition.registerLabel}
            action={previewOnly}
            info={info}
            payment={
              workflow.track === "external"
                ? {
                    payeeName: settings.payeeName || "(payee not set)",
                    bankName: settings.bankName,
                    accountNumber: settings.accountNumber,
                    promptPayId: settings.promptPayId,
                    paymentQr: settings.paymentQr,
                    expectedFee: settings.expectedFee,
                    paymentInstructions: settings.paymentInstructions,
                    paymentImages: settings.paymentImages,
                  }
                : null
            }
          />
        </div>
      </div>

      <div className="hs-card mx-auto max-w-4xl space-y-4 p-5 sm:p-8">
        <p className="hs-eyebrow">Stage F, as a team with ID {sample.code} sees it</p>
        <h2 className="text-xl font-bold text-ink">{definition.f.title}</h2>
        <Markdown source={definition.f.intro} />
        <CompetitionForm
          mode="F"
          formId={form.id}
          token="preview"
          team={sample}
          sections={definition.f.sections}
          maxBytes={MAX_UPLOAD_BYTES}
          submitLabel={definition.f.submitLabel}
          action={previewOnly}
        />
      </div>

      <div className="hs-card mx-auto max-w-4xl space-y-4 p-5 sm:p-8">
        <p className="hs-eyebrow">Stage H · private draft{workflow.stageHActive ? " (switched on)" : ", not visible to anyone outside staff"}</p>
        <h2 className="text-xl font-bold text-ink">{definition.h.title}</h2>
        <Markdown source={definition.h.intro} />
        <CompetitionForm
          mode="H"
          formId={form.id}
          token="preview"
          team={sample}
          sections={definition.h.sections}
          maxBytes={MAX_UPLOAD_BYTES}
          submitLabel={definition.h.submitLabel}
          action={previewOnly}
        />
      </div>
    </div>
  );
}
