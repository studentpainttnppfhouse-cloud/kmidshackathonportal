import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getApplicant } from "@/lib/applicant/session";
import { loadExternalWorkflow } from "@/lib/applicant/workflow";
import { APPLICANT_LOGIN_PATH, MAX_APPLICATIONS_PER_ACCOUNT, canStartApplication, statusLabel } from "@/lib/applicant/rules";
import { signOutApplicant, startApplication } from "@/lib/actions/applicant";
import { availability, bangkokTimestamp } from "@/lib/competition/server";
import { PublicShell } from "@/components/competition-public";

export const metadata: Metadata = { title: "Applications · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  rate: "Too many requests. Wait a minute and try again.",
  unavailable: "The registration form is not available yet.",
  closed: "New applications cannot be started right now.",
};

/**
 * An applicant's own page. Applicant accounts are separate from staff ones:
 * this page only ever looks at the applicant session, and a staff session
 * (or none) sends the visitor to the applicant sign-in.
 */
export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const applicant = await getApplicant();
  if (!applicant) redirect(APPLICANT_LOGIN_PATH);
  const { error } = await searchParams;

  const [apps, loaded] = await Promise.all([
    db.applicantApplication.findMany({ where: { accountId: applicant.id }, orderBy: { createdAt: "desc" } }),
    loadExternalWorkflow(),
  ]);
  const state = loaded ? availability(loaded.workflow) : "draft";
  const teams = await db.competitionTeam.findMany({
    where: { id: { in: apps.map((a) => a.teamId).filter((id): id is string => Boolean(id)) } },
    select: { id: true, teamCode: true, teamName: true, registrationStatus: true, paymentStatus: true },
  });
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const canStart = canStartApplication(apps.length, state);

  return (
    <PublicShell>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="hs-eyebrow">Applicant account</p>
          <h1 className="mt-1 text-2xl font-bold text-ink">Applications</h1>
          <p className="mt-1 text-sm text-muted">Signed in as {applicant.email}</p>
        </div>
        <form action={signOutApplicant}>
          <button type="submit" className="hs-btn hs-btn-secondary px-3 py-1.5 text-xs">
            Sign out
          </button>
        </form>
      </div>

      {error && ERRORS[error] ? (
        <p role="alert" className="hs-feedback hs-feedback-error mt-4">
          <span aria-hidden="true">⚠</span> {ERRORS[error]}
        </p>
      ) : null}

      <ul className="mt-6 space-y-3">
        {apps.map((app) => {
          const team = app.teamId ? teamById.get(app.teamId) : undefined;
          return (
            <li key={app.id} className="rounded-2xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-ink">{team ? `${team.teamName} (${team.teamCode})` : "Team registration, external track"}</p>
                <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-bold text-brand-deep">{statusLabel(app.status)}</span>
              </div>
              <p className="mt-1 text-sm text-muted">
                {app.status === "submitted" && app.submittedAt
                  ? `Submitted ${bangkokTimestamp(app.submittedAt)}`
                  : `Started ${bangkokTimestamp(app.createdAt)}`}
              </p>
              {team ? <p className="mt-1 text-sm text-muted">Status: {team.registrationStatus}. Payment: {team.paymentStatus}.</p> : null}
              <Link href={`/applications/${app.id}`} className="mt-3 inline-block text-sm font-semibold text-brand-deep">
                {app.status === "draft" && state === "open" ? "Continue editing →" : "View →"}
              </Link>
            </li>
          );
        })}
        {apps.length === 0 ? <li className="text-sm text-muted">You have no applications yet.</li> : null}
      </ul>

      <div className="mt-6">
        {canStart.ok ? (
          <form action={startApplication}>
            <button type="submit" className="hs-btn hs-btn-primary">
              Start {apps.length === 0 ? "an" : "another"} application
            </button>
          </form>
        ) : state === "not_yet_open" && loaded?.workflow.opensAt ? (
          <p className="rounded-xl bg-tint px-3 py-2 text-sm font-semibold text-brand-deep">
            Registration opens {bangkokTimestamp(loaded.workflow.opensAt)}. You will be able to start your application here then.
          </p>
        ) : (
          <p className="text-sm text-muted">
            {apps.length >= MAX_APPLICATIONS_PER_ACCOUNT ? canStart.error : state === "closed" ? "Registration has closed." : canStart.error}
          </p>
        )}
      </div>
    </PublicShell>
  );
}
