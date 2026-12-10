import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/authorize";
import { canManageJudging } from "@/lib/policy";
import { Banner, Card, PageHeader, SectionTitle } from "@/components/ui";
import { compareEntries, FINALIST_ZONE, JUDGING_YEAR, inFinalistZone, type RankEntry } from "@/lib/competition/judging";
import { countScores, loadJudging, loadResults } from "@/lib/competition/judging-server";
import { JudgesPanel, OpenSwitch, RubricEditor } from "./manage-forms";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Manage judging" };
export const dynamic = "force-dynamic";

export default async function ManageJudgingPage() {
  await guardPage();
  const viewer = await requireViewer();
  if (!canManageJudging(viewer)) redirect("/judging");

  const [{ open, saved }, results, scoreCount, users] = await Promise.all([
    loadJudging(),
    loadResults(),
    countScores(),
    db.user.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true, nickname: true, email: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const judgeIds = new Set(results.judges.map((j) => j.id));
  const candidates = users
    .filter((u) => !judgeIds.has(u.id))
    .map((u) => ({ id: u.id, label: `${u.nickname || u.name} (${u.email})` }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Round 1 ${JUDGING_YEAR}`}
        title="Manage judging"
        subtitle="Choose judges, set the rubric, open judging and read the results."
        action={
          <>
            <Link href="/judging" className="hs-btn hs-btn-secondary">
              All entries
            </Link>
            <a href={`/api/judging/export?year=${JUDGING_YEAR}`} className="hs-btn hs-btn-primary">
              Download results (CSV)
            </a>
          </>
        }
      />

      <Card>
        <SectionTitle>Status</SectionTitle>
        <OpenSwitch open={open} />
      </Card>

      <Card>
        <SectionTitle>Judges</SectionTitle>
        <JudgesPanel judges={results.judges} candidates={candidates} />
      </Card>

      <Card>
        <SectionTitle>Rubric</SectionTitle>
        {!saved ? (
          <div className="mb-4">
            <Banner tone="warn">
              The V2 rubric is loaded. Four judges each score five categories from 0 to 9. Weighted totals are out of 100.
            </Banner>
          </div>
        ) : null}
        <RubricEditor rubric={results.rubric} hasScores={scoreCount > 0} />
      </Card>

      <Card>
        <SectionTitle>Overall results</SectionTitle>
        <p className="mb-3 text-sm text-muted">
          The top {FINALIST_ZONE} teams across both tracks are highlighted. Confirm all four scores before selecting finalists.
        </p>
        <ResultsTable list={[...results.entries].sort(compareEntries)} rubric={results.rubric} />
      </Card>
    </div>
  );
}

function ResultsTable({
  list,
  rubric,
}: {
  list: RankEntry[];
  rubric: { id: string; label: string; max: number }[];
}) {
  if (list.length === 0) return <p className="text-sm text-muted">No final entries yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs uppercase text-faint">
          <tr>
            <th className="py-2 pr-3">#</th>
            <th className="py-2 pr-3">Team ID</th>
            <th className="py-2 pr-3">Team</th>
            <th className="py-2 pr-3">Project</th>
            <th className="py-2 pr-3">Judges</th>
            <th className="py-2 pr-3">Mean total</th>
            {rubric.map((c) => (
              <th key={c.id} className="py-2 pr-3" title={c.label}>
                {c.label.length > 18 ? `${c.label.slice(0, 16)}...` : c.label}
              </th>
            ))}
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {list.map((e, i) => (
            <tr key={e.submissionId} className={`border-t border-line ${inFinalistZone(e.track, i, e) ? "bg-tint" : ""}`}>
              <td className="py-2 pr-3">{e.agg.judgeCount ? i + 1 : "-"}</td>
              <td className="py-2 pr-3 font-mono text-xs">{e.teamCode}</td>
              <td className="py-2 pr-3 text-ink">{e.teamName}</td>
              <td className="py-2 pr-3 text-muted">{e.title || "Untitled"}</td>
              <td className="py-2 pr-3">{e.agg.judgeCount}</td>
              <td className="py-2 pr-3 font-semibold text-ink">{e.agg.judgeCount ? e.agg.meanTotal : "-"}</td>
              {rubric.map((c) => (
                <td key={c.id} className="py-2 pr-3 text-muted">
                  {e.agg.judgeCount ? e.agg.means[c.id] : "-"}
                </td>
              ))}
              <td className="py-2">
                {inFinalistZone(e.track, i, e) ? (
                  <span className="rounded-full bg-tint px-2 py-0.5 text-xs font-semibold text-brand-deep">
                    In the finalist zone
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
