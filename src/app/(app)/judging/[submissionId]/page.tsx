import { durationSeconds, MAX_VIDEO_SECONDS } from "@/lib/competition/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/authorize";
import { canSeeJudgingResults } from "@/lib/policy";
import { Banner, Card, PageHeader } from "@/components/ui";
import { JUDGING_YEAR } from "@/lib/competition/judging";
import { isJudge, loadEntry, loadJudging } from "@/lib/competition/judging-server";
import { ScoreForm } from "./score-form";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Score an entry" };
export const dynamic = "force-dynamic";

export default async function ScorePage({ params }: { params: Promise<{ submissionId: string }> }) {
  await guardPage();
  const { submissionId } = await params;
  const viewer = await requireViewer();
  const judge = await isJudge(viewer.id);
  if (!judge && !canSeeJudgingResults(viewer)) redirect("/dashboard?denied=page");

  const [{ rubric, open }, entry] = await Promise.all([loadJudging(), loadEntry(submissionId)]);
  if (!entry) notFound();

  const mine = judge
    ? await db.competitionScore.findUnique({
        where: { submissionId_judgeUserId: { submissionId, judgeUserId: viewer.id } },
        select: { scores: true, comment: true },
      })
    : null;
  const canScore = judge && open;
  const d = entry.details;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Round 1 ${JUDGING_YEAR}`}
        title={d.title || "Untitled project"}
        subtitle={`${entry.teamCode} · ${entry.teamName} · ${entry.track === "internal" ? "Internal" : "External"} track`}
        action={
          <Link href="/judging" className="hs-btn hs-btn-secondary">
            Back to all entries
          </Link>
        }
      />
      <Card>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="hs-label">Language</dt>
            <dd className="text-ink">{d.language || "-"}</dd>
          </div>
          <div>
            <dt className="hs-label">Video length</dt>
            <dd className="text-ink">{d.videoLength || "-"}{(durationSeconds(d.videoLength) ?? 0) > MAX_VIDEO_SECONDS && " · Over 4 minutes. Verify the duration and apply the V2 score deduction."}</dd>
          </div>
          <div>
            <dt className="hs-label">Entry folder</dt>
            <dd>
              {d.driveUrl ? (
                <a href={d.driveUrl} target="_blank" rel="noreferrer noopener" className="text-brand-deep underline">
                  Open the Drive folder
                </a>
              ) : (
                <span className="text-faint">No link</span>
              )}
            </dd>
          </div>
        </dl>
      </Card>
      {!judge ? (
        <Banner>You are not a judge, so you can read this entry but not score it.</Banner>
      ) : !open ? (
        <Banner tone="warn">Judging is closed. You cannot change scores right now.</Banner>
      ) : null}
      <Card>
        <ScoreForm
          submissionId={submissionId}
          rubric={rubric}
          disabled={!canScore}
          initialScores={(mine?.scores as Record<string, number> | undefined) ?? {}}
          initialComment={mine?.comment ?? ""}
        />
      </Card>
    </div>
  );
}
