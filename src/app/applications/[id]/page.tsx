import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getApplicant } from "@/lib/applicant/session";
import { APPLICANT_LOGIN_PATH, canEditDraft, parseDraft, statusLabel } from "@/lib/applicant/rules";
import { saveApplicationDraft, submitApplication } from "@/lib/actions/applicant";
import { MAX_UPLOAD_BYTES } from "@/lib/attachments";
import { availability, bangkokTimestamp, loadPublicWorkflow } from "@/lib/competition/server";
import { CompetitionForm } from "@/components/competition-form";
import { InfoButtons } from "@/components/competition-info";
import { EventLinks, Markdown, PublicShell, buildInfoDocs } from "@/components/competition-public";

export const metadata: Metadata = { title: "Application · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * One application. A draft is editable (and can be saved again and again)
 * while registration is open. Once submitted it is read-only: submitting
 * creates the team's registration, which is never edited in place.
 */
export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const applicant = await getApplicant();
  if (!applicant) redirect(APPLICANT_LOGIN_PATH);
  const { id } = await params;

  // Scoped to the signed-in account: someone else's id is simply not found.
  const app = id.length <= 64 ? await db.applicantApplication.findFirst({ where: { id, accountId: applicant.id } }) : null;
  if (!app) notFound();

  const workflow = await db.competitionWorkflow.findUnique({ where: { id: app.workflowId }, select: { formId: true } });
  const loaded = workflow ? await loadPublicWorkflow(workflow.formId) : null;
  if (!loaded || loaded.workflow.track !== "external") notFound();
  const { form, definition, settings } = loaded;
  const state = availability(loaded.workflow);

  const back = (
    <Link href="/applications" className="text-sm font-semibold text-brand-deep">
      ← All applications
    </Link>
  );

  if (app.status === "submitted") {
    const team = app.teamId
      ? await db.competitionTeam.findUnique({
          where: { id: app.teamId },
          select: { teamCode: true, teamName: true, memberCount: true, registrationStatus: true, paymentStatus: true, registeredAt: true },
        })
      : null;
    return (
      <PublicShell>
        {back}
        <h1 className="mt-4 text-2xl font-bold text-ink">{definition.title}</h1>
        <div role="status" className="mt-5 rounded-2xl border border-line bg-tint/40 p-5">
          <p className="text-lg font-bold text-ink">Submitted</p>
          {team ? (
            <dl className="mt-3 space-y-1 text-sm text-muted">
              <div>Team ID: <strong className="text-ink">{team.teamCode}</strong></div>
              <div>Team name: <strong className="text-ink">{team.teamName}</strong></div>
              <div>Members: {team.memberCount}</div>
              <div>Registered {bangkokTimestamp(team.registeredAt)}</div>
              <div>Registration: {team.registrationStatus}. Payment: {team.paymentStatus}.</div>
            </dl>
          ) : null}
          <p className="mt-3 text-sm text-muted">
            A submitted application cannot be edited here. We emailed your private team link to Member 1. Use it for Round 1
            submissions. If you lost it, use &ldquo;Get your team link again&rdquo; on the registration page.
          </p>
        </div>
      </PublicShell>
    );
  }

  const editable = canEditDraft(app, state);
  if (!editable.ok) {
    return (
      <PublicShell>
        {back}
        <h1 className="mt-4 text-2xl font-bold text-ink">{definition.title}</h1>
        <p className="mt-2 text-xs font-bold text-brand-deep">{statusLabel(app.status)}</p>
        <p className="mt-4 rounded-2xl border border-line bg-surface-2 p-4 text-sm text-muted">{editable.error}</p>
        {loaded.workflow.opensAt && state === "not_yet_open" ? (
          <p className="mt-3 text-sm text-muted">Registration opens {bangkokTimestamp(loaded.workflow.opensAt)}.</p>
        ) : null}
      </PublicShell>
    );
  }

  const payment = {
    payeeName: settings.payeeName,
    bankName: settings.bankName,
    accountNumber: settings.accountNumber,
    promptPayId: settings.promptPayId,
    paymentQr: settings.paymentQr,
    expectedFee: settings.expectedFee,
    paymentInstructions: settings.paymentInstructions,
    paymentImages: settings.paymentImages,
  };
  const info = buildInfoDocs(form.id, settings, "external");

  return (
    <PublicShell>
      {back}
      <h1 className="mt-4 text-2xl font-bold text-ink">{definition.title}</h1>
      {loaded.workflow.closesAt ? (
        <p className="mt-2 rounded-xl bg-tint px-3 py-2 text-sm font-semibold text-brand-deep">
          Registration closes {bangkokTimestamp(loaded.workflow.closesAt)}
        </p>
      ) : null}
      <p className="mt-3 rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-muted">
        This is a draft. Use <strong>Save draft</strong> to keep your answers and come back later. Uploaded files and payment
        proof are not kept in a draft, so attach them again before you submit. Once you submit, you cannot edit the application.
      </p>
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
          action={submitApplication}
          payment={payment}
          info={info}
          draft={parseDraft(app.answers)}
          draftAction={saveApplicationDraft}
          hidden={{ applicationId: app.id }}
        />
      </div>
    </PublicShell>
  );
}
