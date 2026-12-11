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
import { draftNames } from "@/lib/applicant/draft-files";
import { Markdown, buildInfoDocs } from "@/components/competition-public";
import { PromptEnvelope } from "@/components/applicant/prompt-envelope";
import { CHALLENGE_PROMPT, CHALLENGE_TITLE } from "@/components/applicant/challenge-prompt";
import { LineGroupCard } from "@/components/line-group";

export const metadata: Metadata = { title: "Application · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * One application. A draft is editable (and can be saved again and again)
 * while registration is open. Once submitted it is read-only: submitting
 * creates the team's registration, which is never edited in place.
 */
export default async function ApplicationPage({ params, searchParams }: { searchParams: Promise<{step?:string;tab?:string}>; params: Promise<{ id: string }> }) {
  const applicant = await getApplicant();
  if (!applicant) redirect(APPLICANT_LOGIN_PATH);
  const { id } = await params;
  const { step, tab: tabParam } = await searchParams;

  // Scoped to the signed-in account: someone else's id is simply not found.
  const app = id.length <= 64 ? await db.applicantApplication.findFirst({ where: { id, accountId: applicant.id } }) : null;
  if (!app) notFound();

  const workflow = await db.competitionWorkflow.findUnique({ where: { id: app.workflowId }, select: { formId: true } });
  const loaded = workflow ? await loadPublicWorkflow(workflow.formId) : null;
  if (!loaded) notFound();
  const { form, definition, settings } = loaded;
  const state = availability(loaded.workflow);

  const back = (
    <Link href="/applications" className="ad-back text-sm font-semibold text-brand-deep">
      ← My application
    </Link>
  );

  type Tab = { key: string; label: string; body: React.ReactNode };
  const shell = (title: React.ReactNode, tabs: Tab[], fallback: string) => {
    const current = tabs.find((t) => t.key === tabParam) ?? tabs.find((t) => t.key === fallback) ?? tabs[0];
    return (
      <div className="ad-page ap-page">
        {back}
        <h1>{title}</h1>
        <div className="ap-layout">
          <nav className="ap-tabs" aria-label="Application sections">
            {tabs.map((t) => (
              <Link key={t.key} href={`/applications/${id}?tab=${t.key}`} scroll={false} replace
                aria-current={t.key === current.key ? "page" : undefined} className="ap-tab">
                {t.label}
              </Link>
            ))}
          </nav>
          <section className="ap-content" aria-label={current.label}>
            <h2 className="ap-h2">{current.label}</h2>
            {current.body}
          </section>
        </div>
      </div>
    );
  };
  const promptTab: Tab = {
    key: "prompt",
    label: "Prompt",
    body: (
      <div className="ap-card">
        <p className="ap-lede">Your challenge prompt is sealed in the envelope. Open it when you are ready to read it.</p>
        <PromptEnvelope prompt={CHALLENGE_PROMPT} title={CHALLENGE_TITLE} />
      </div>
    ),
  };

  if (app.status === "submitted") {
    const team = app.teamId
      ? await db.competitionTeam.findUnique({
          where: { id: app.teamId },
          select: {
            teamCode: true, teamName: true, memberCount: true, registrationStatus: true, paymentStatus: true, registeredAt: true,
            submissions: { select: { stage: true, status: true } },
          },
        })
      : null;
    const roundDone = team?.submissions.some((s) => s.stage === "F" && s.status === "final");
    const active = !!team && !["rejected", "withdrawn"].includes(team.registrationStatus);
    const tabs: Tab[] = [
      {
        key: "overview",
        label: "Overview",
        body: (
          <div role="status" className="ap-card">
            <p className="ap-status">Submitted</p>
            {team ? (
              <p className="ap-lede">
                {team.teamName} ({team.teamCode}) is registered. Registration: {team.registrationStatus}.
              </p>
            ) : null}
            <p className="ap-lede">Use the other sections to see your team, read the prompt, sign the consent forms and manage your Round 1 entry.</p>
            {active ? <LineGroupCard /> : null}
          </div>
        ),
      },
      promptTab,
      {
        key: "team",
        label: "Team",
        body: (
          <div className="ap-card">
            {team ? (
              <dl className="ap-dl">
                <div><dt>Team ID</dt><dd>{team.teamCode}</dd></div>
                <div><dt>Team name</dt><dd>{team.teamName}</dd></div>
                <div><dt>Members</dt><dd>{team.memberCount}</dd></div>
                <div><dt>Registered</dt><dd>{bangkokTimestamp(team.registeredAt)}</dd></div>
                <div><dt>Registration</dt><dd>{team.registrationStatus}</dd></div>
              </dl>
            ) : (
              <p className="ap-lede">Team details are not available yet.</p>
            )}
          </div>
        ),
      },
      {
        key: "submissions",
        label: "Submissions",
        body: (
          <div className="ap-card">
            <p className="ap-lede">
              {roundDone ? "Your Round 1 project is submitted." : active ? "Your Round 1 project has not been submitted yet." : "Round 1 is not available for this registration."}
            </p>
            {active ? (
              <p><Link className="ap-link" href={`/applications/${app.id}/project`}>{roundDone ? "View or edit Round 1 project" : "Submit Round 1 project"} →</Link></p>
            ) : null}
            <p className="ap-lede">Finalist confirmation is managed from <Link className="ap-link" href="/applications">My application</Link>.</p>
          </div>
        ),
      },
      {
        key: "consent",
        label: "Consent",
        body: (
          <div className="ap-card">
            <p className="ap-lede">
              Each member signs a consent form for each round, with a parent or guardian if they are under 18. We email a link to every
              member, and you can also sign here.
            </p>
            <ul className="ap-lede">
              <li>Part 1, Round 1: opens after the organizers confirm your registration and documents.</li>
              <li>Part 2, on-site final: opens only if your team is selected for the final.</li>
            </ul>
            {active ? (
              <>
                <p><Link className="ap-link" href={`/applications/${app.id}/consent?part=1`}>Consent Part 1: Round 1 →</Link></p>
                <p><Link className="ap-link" href={`/applications/${app.id}/consent?part=2`}>Consent Part 2: on-site final →</Link></p>
              </>
            ) : null}
          </div>
        ),
      },
      {
        key: "payment",
        label: "Payment",
        body: (
          <div className="ap-card">
            <p className="ap-lede">
              {team ? `Payment: ${team.paymentStatus}.` : "Payment details are not available yet."}{" "}
              Return to My application to check payment.
            </p>
          </div>
        ),
      },
    ];
    return shell(definition.title, tabs, "overview");
  }

  const editable = canEditDraft(app, state);
  if (!editable.ok) {
    const tabs: Tab[] = [
      {
        key: "overview",
        label: "Overview",
        body: (
          <div className="ap-card">
            <p className="ap-status">{statusLabel(app.status)}</p>
            <p className="ap-lede">{editable.error}</p>
            {loaded.workflow.opensAt && state === "not_yet_open" ? (
              <p className="ap-lede">Registration opens {bangkokTimestamp(loaded.workflow.opensAt)}.</p>
            ) : null}
          </div>
        ),
      },
      promptTab,
    ];
    return shell(definition.title, tabs, "overview");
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
  const external = loaded.workflow.track === "external";
  const info = buildInfoDocs(form.id, settings, loaded.workflow.track);
  const draft = parseDraft(app.answers);
  const hasMembers = draft[external ? "c_E-A05" : "c_I-A04"];
  const tabs: Tab[] = [
    {
      key: "overview",
      label: "Overview",
      body: (
        <div className="ap-card">
          <p className="ap-lede">Save your draft to keep answers and attachments. After registration, return to My application to submit your Round 1 project.</p>
          <InfoButtons info={info} show={["rules", "privacy"]} />
          <details><summary>Eligibility and deadlines</summary><Markdown source={definition.intro} /></details>
          <p><Link className="ap-link" href={`/applications/${app.id}?tab=registration`}>Continue registration →</Link></p>
        </div>
      ),
    },
    promptTab,
    {
      key: "registration",
      label: external ? "Registration and payment" : "Registration",
      body: (
        <div className="ad-panel ap-form">
          <CompetitionForm
            mode="register"
            formId={form.id}
            sections={definition.sections}
            maxBytes={MAX_UPLOAD_BYTES}
            submitLabel={definition.registerLabel}
            action={submitApplication}
            payment={external ? payment : null}
            info={info}
            draft={draft}
            savedFiles={await draftNames(app.id)}
            initialStep={step === "C" && !hasMembers ? "A" : step}
            draftAction={saveApplicationDraft}
            hidden={{ applicationId: app.id }}
          />
        </div>
      ),
    },
  ];
  return shell(`${external ? "External" : "KMIDS internal"} registration`, tabs, step ? "registration" : "overview");
}
