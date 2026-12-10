import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getViewer } from "@/lib/session";
import { isPublicForm, parseDefinition } from "@/lib/forms-schema";
import { MAX_UPLOAD_BYTES } from "@/lib/attachments";
import { FormFill } from "@/components/form-fill";
import { formatDateLong } from "@/lib/dates";
import { availability, bangkokTimestamp, loadPublicWorkflow } from "@/lib/competition/server";
import { capacityOf } from "@/lib/competition/schema";
import { registerCompetitionTeam } from "@/lib/actions/competition-public";
import { CompetitionForm } from "@/components/competition-form";
import { InfoButtons } from "@/components/competition-info";
import { EventLinks, Markdown, PublicShell, buildInfoDocs } from "@/components/competition-public";

export const metadata: Metadata = { title: "Form · Hackathon Studio", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * The share link for a portal form. Lives outside the (app) group so it needs
 * no account. Staff-only forms bounce into the portal (or to sign-in); public
 * forms are answered right here, email first.
 */
export default async function PublicFormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // Competition registration forms have their own page and their own rules.
  const competition = await loadPublicWorkflow(id);
  if (competition) return <CompetitionRegistrationPage loaded={competition} />;

  const viewer = await getViewer();

  const form = await db.form.findFirst({
    where: { OR: [{ id }, { slug: id }], deletedAt: null, type: "internal" },
    select: { id: true, title: true, description: true, schema: true, isOpen: true, deadline: true },
  });
  if (!form) notFound();

  const definition = parseDefinition(form.schema);
  if (!isPublicForm(definition)) {
    if (viewer) redirect(`/forms/${form.id}`);
    redirect("/login");
  }
  if (!definition) notFound();

  const closed = !form.isOpen || (form.deadline !== null && form.deadline.getTime() < Date.now());

  return (
    <main className="min-h-screen bg-brand-wash px-4 py-8 sm:py-12">
      {closed ? (
        <div className="hs-card mx-auto max-w-2xl p-5 sm:p-8">
          <h1 className="text-2xl font-bold text-ink">{form.title}</h1>
          <p className="mt-2 text-sm text-muted">
            {form.deadline && form.deadline.getTime() < Date.now()
              ? `Not accepting answers. The deadline passed on ${formatDateLong(form.deadline)}.`
              : "Not accepting answers. The person running this form has closed it."}
          </p>
        </div>
      ) : (
        <FormFill
          formId={form.id}
          title={form.title}
          description={form.description}
          definition={definition}
          existing={null}
          maxBytes={MAX_UPLOAD_BYTES}
          askEmail
          lockedEmail={viewer?.email ?? null}
        />
      )}
      <p className="mx-auto mt-4 max-w-2xl text-center text-xs text-faint">
        {form.deadline && !closed ? `Closes ${formatDateLong(form.deadline)} · ` : ""}
        KMIDS Hackathon Studio
        {viewer ? (
          <>
            {" · "}
            <Link href="/dashboard" className="text-brand-deep">
              Back to the portal
            </Link>
          </>
        ) : null}
      </p>
    </main>
  );
}

async function CompetitionRegistrationPage({
  loaded,
}: {
  loaded: NonNullable<Awaited<ReturnType<typeof loadPublicWorkflow>>>;
}) {
  const { form, workflow, definition, settings } = loaded;
  const state = availability(workflow);
  // Before release (a draft, or published but not open yet) the permanent link
  // and QR code already work: they show that the form is coming, and nothing
  // else. No question is shown and nothing can be submitted until it opens;
  // the submit actions check the same availability on the server.
  if (state === "draft" || state === "not_yet_open") {
    return (
      <PublicShell>
        <h1 className="text-2xl font-bold text-ink">{definition.title}</h1>
        <div className="mt-6 rounded-2xl border border-line bg-tint/40 p-5">
          <p className="text-lg font-bold text-ink">This form will be released soon.</p>
          {workflow.opensAt && workflow.opensAt.getTime() > Date.now() ? (
            <p className="mt-2 text-sm text-muted">Registration opens {bangkokTimestamp(workflow.opensAt)}.</p>
          ) : null}
          <p className="mt-2 text-sm text-muted">
            Save this link. The same link and QR code will open the form once it is released.
          </p>
        </div>
      </PublicShell>
    );
  }

  const payment =
    workflow.track === "external"
      ? {
          payeeName: settings.payeeName,
          bankName: settings.bankName,
          accountNumber: settings.accountNumber,
          promptPayId: settings.promptPayId,
          paymentQr: settings.paymentQr,
          expectedFee: settings.expectedFee,
          paymentInstructions: settings.paymentInstructions,
          paymentImages: settings.paymentImages,
        }
      : null;
  const info = buildInfoDocs(form.id, settings, workflow.track);

  // The external track has a strict cap, first come, first served.
  const cap = workflow.track === "external" ? capacityOf(settings) : null;
  const taken =
    cap !== null && state === "open"
      ? await db.competitionTeam.count({
          where: { workflowId: workflow.id, registrationStatus: { notIn: ["rejected", "withdrawn"] } },
        })
      : 0;
  const full = cap !== null && taken >= cap;

  return (
    <PublicShell
      footer={
        <>
          <Link href={`/f/${form.id}/recover`} className="text-brand-deep">
            Already registered? Get your team link again
          </Link>
          {" · "}
        </>
      }
    >
      <h1 className="text-2xl font-bold text-ink">{definition.title}</h1>
      {workflow.closesAt ? (
        <p className="mt-2 rounded-xl bg-tint px-3 py-2 text-sm font-semibold text-brand-deep">
          Registration and Round 1 submission close {bangkokTimestamp(workflow.closesAt)}
        </p>
      ) : null}
      <Markdown source={definition.intro} className="mt-4" />
      <div className="mt-4 space-y-2">
        <InfoButtons info={info} show={["rules", "privacy"]} />
        <EventLinks settings={settings} />
      </div>

      <div className="mt-8">
        {state === "open" && full ? (
          <div className="rounded-2xl border border-line bg-surface-2 p-4">
            <p className="text-lg font-bold text-ink">Registration is full</p>
            <p className="mt-1 text-sm text-muted">All {cap} places have been taken. Thank you for your interest.</p>
          </div>
        ) : state === "open" ? (
          <CompetitionForm
            mode="register"
            formId={form.id}
            sections={definition.sections}
            maxBytes={MAX_UPLOAD_BYTES}
            submitLabel={definition.registerLabel}
            action={registerCompetitionTeam}
            payment={payment}
            info={info}
          />
        ) : (
          <p className="text-sm text-muted">Registration has closed.</p>
        )}
      </div>
    </PublicShell>
  );
}
