import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/authorize";
import { canCompetition } from "@/lib/policy";
import { installCompetitionDrafts } from "@/lib/actions/competition-admin";
import { bangkokTimestamp } from "@/lib/competition/server";
import { guardPage } from "@/lib/page-guard";
import { TemplatePicker } from "@/components/competition-manage";
import { CompetitionDirectory } from "@/components/competition-register";

export const metadata: Metadata = { title: "Competition forms" };
export const dynamic = "force-dynamic";

export default async function CompetitionFormsPage() {
  await guardPage();
  const viewer = await requireViewer();
  if (!canCompetition(viewer, "view")) notFound();
  const workflows = await db.competitionWorkflow.findMany({
    select: { formId: true, track: true, status: true, installKey: true, opensAt: true, closesAt: true, _count: { select: { teams: true } } },
    orderBy: [{ year: "desc" }, { track: "desc" }, { createdAt: "asc" }],
  });
  const forms = await db.form.findMany({
    where: { id: { in: workflows.map(w => w.formId) }, deletedAt: null },
    select: { id: true, title: true },
  });
  const titles = new Map(forms.map(f => [f.id, f.title]));
  const entries = workflows.filter(w => titles.has(w.formId)).map(w => {
    const closed = w.closesAt && w.closesAt.getTime() <= Date.now();
    const open = w.status === "published" && w.opensAt && w.opensAt.getTime() <= Date.now() && w.closesAt && !closed;
    const date = open || closed ? w.closesAt : w.opensAt;
    return {
      id: w.formId, title: titles.get(w.formId)!, track: w.track, count: w._count.teams,
      status: w.status !== "published" ? "Draft" : closed ? "Closed" : open ? "Open" : "Scheduled",
      schedule: date ? `${closed ? "Closed" : open ? "Closes" : "Opens"} ${bangkokTimestamp(date)}` : "Schedule not set",
    };
  });
  const mayEdit = canCompetition(viewer, "edit");
  return (
    <div className="hs-enter space-y-5">
      <CompetitionDirectory entries={entries} />
      {!entries.length && <p className="text-muted">No competition forms yet.</p>}
      {mayEdit && workflows.filter(w => w.installKey).length < 2 && (
        <form action={installCompetitionDrafts}>
          <button className="hs-btn hs-btn-primary">Install 2027 competition drafts</button>
        </form>
      )}
      {mayEdit && <details className="hs-disclosure"><summary>New competition form</summary><div className="pt-4"><TemplatePicker /></div></details>}
    </div>
  );
}
