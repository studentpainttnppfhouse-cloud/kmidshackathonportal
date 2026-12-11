import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getApplicant } from "@/lib/applicant/session";
import { teamForApplication } from "@/lib/applicant/workflow";
import { db } from "@/lib/db";
import { keyQuestionIds, type CAnswers } from "@/lib/competition/schema";
import { loadPublicWorkflow } from "@/lib/competition/server";
import { parsePart, type ConsentPart } from "@/lib/competition/consent";
import { ConsentParts, PART_TITLE } from "@/components/competition-consent-parts";

export const metadata = { title: "Consent forms · KMIDS Hackathon 2027", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Consent from the applicant portal. Part 1 opens once staff accept the
 * registration and documents; Part 2 only for finalists. Both also need the
 * organizers to publish the wording. Members without the account sign through
 * the team link emailed to every member.
 */
export default async function ConsentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ part?: string }>;
}) {
  if (!(await getApplicant())) redirect("/applicant/login");
  const { id } = await params;
  const { part: rawPart } = await searchParams;
  const team = await teamForApplication(id);
  if (!team || ["withdrawn", "rejected"].includes(team.registrationStatus)) notFound();
  const row = await db.competitionWorkflow.findUnique({ where: { id: team.workflowId }, select: { formId: true } });
  const loaded = row && (await loadPublicWorkflow(row.formId));
  if (!loaded || loaded.workflow.status !== "published") notFound();

  const one = parsePart(rawPart);
  const parts: ConsentPart[] = one ? [one] : [1, 2];
  const answers = ((team.registration as { answers?: CAnswers }).answers ?? {}) as CAnswers;
  const keys = keyQuestionIds(loaded.workflow.track);
  const roster = Array.from({ length: team.memberCount }, (_, i) => answers[keys.memberName(i + 1)] || `Member ${i + 1}`);

  return (
    <div className="ad-page">
      <Link className="ad-back" href="/applications">
        ← My application
      </Link>
      <h1>{one ? `Consent: ${PART_TITLE[one]}` : "Consent forms"}</h1>
      <p className="ad-caption">
        {team.teamName} · {team.teamCode} · {roster.join(", ")}
      </p>
      <p>
        Each member signs on their own card. Members under 18 sign with a parent or guardian. Members who are 18 or older may sign alone. Part 1 opens after the organizers
        confirm your registration and documents. Part 2 opens only if your team is selected for the final. We also email
        a link to every member, so members can sign on their own device.
      </p>
      <div className="mt-4 space-y-4">
        <ConsentParts formId={loaded.form.id} token={`app:${id}`} settings={loaded.settings} team={team} roster={roster} parts={parts} />
      </div>
      {one ? (
        <p className="mt-4">
          <Link className="ad-action" href={`/applications/${id}/consent?part=${one === 1 ? 2 : 1}`}>
            Go to Part {one === 1 ? 2 : 1} <span aria-hidden="true">→</span>
          </Link>
        </p>
      ) : null}
    </div>
  );
}
