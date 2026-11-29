import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/authorize";
import { canManageJudging, canSeeJudgingResults } from "@/lib/policy";
import { Banner, Card, EmptyState, PageHeader } from "@/components/ui";
import { JUDGING_YEAR, maxTotal } from "@/lib/competition/judging";
import { isJudge, loadEntries, loadJudging } from "@/lib/competition/judging-server";
import { EntryList } from "./entry-list";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Judging" };
export const dynamic = "force-dynamic";

export default async function JudgingPage() {
  await guardPage();
  const viewer = await requireViewer();
  const judge = await isJudge(viewer.id);
  const staff = canSeeJudgingResults(viewer);
  if (!judge && !staff) redirect("/dashboard?denied=page");

  const { rubric, open } = await loadJudging();
  const manage = canManageJudging(viewer);
  const action = manage ? (
    <Link href="/judging/manage" className="hs-btn hs-btn-secondary">
      Manage judging
    </Link>
  ) : undefined;

  if (!open && !manage && !staff) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow={`Round 1 ${JUDGING_YEAR}`} title="Judging" />
        <Card>
          <EmptyState title="Judging is not open yet" hint="You will be able to score entries here once judging opens." />
        </Card>
      </div>
    );
  }

  const entries = await loadEntries();
  const mine = judge
    ? await db.competitionScore.findMany({
        where: { judgeUserId: viewer.id, submissionId: { in: entries.map((e) => e.submissionId) } },
        select: { submissionId: true, total: true },
      })
    : [];
  const scoreById = new Map(mine.map((s) => [s.submissionId, s.total]));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Round 1 ${JUDGING_YEAR}`}
        title="Judging"
        subtitle="Both tracks together. Open an entry to read its details and give scores."
        action={action}
      />
      <Banner tone={open ? "ok" : "warn"}>
        {open
          ? `Judging is open. Each entry is scored out of ${maxTotal(rubric)}.`
          : judge
            ? "Judging is not open yet. You can look at entries but not score them."
            : "Judging is closed."}
      </Banner>
      {!judge ? <Banner>You are not a judge, so you can look at entries but not score them.</Banner> : null}
      <Card>
        <EntryList
          canScore={judge && open}
          isJudge={judge}
          entries={entries.map((e) => ({
            submissionId: e.submissionId,
            teamCode: e.teamCode,
            teamName: e.teamName,
            track: e.track,
            title: e.details.title,
            language: e.details.language,
            videoLength: e.details.videoLength,
            driveUrl: e.details.driveUrl,
            myTotal: scoreById.get(e.submissionId) ?? null,
          }))}
          max={maxTotal(rubric)}
        />
      </Card>
    </div>
  );
}
