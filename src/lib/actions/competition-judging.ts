"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireViewer } from "@/lib/authorize";
import { canManageJudging, type Viewer } from "@/lib/policy";
import { rateLimit, retryMessage, RULES } from "@/lib/rate-limit";
import { JUDGING_YEAR, parseRubric, rubricProblem, sameRubric, totalOf, validateScores } from "@/lib/competition/judging";
import { countScores, isJudge, loadJudging } from "@/lib/competition/judging-server";

export type JudgingState = { error?: string; ok?: string };

function limited(viewer: Viewer): string | null {
  const limit = rateLimit(`write:${viewer.id}`, RULES.write);
  return limit.ok ? null : retryMessage(limit.retryAfter);
}

async function manager(): Promise<{ viewer: Viewer } | { error: string }> {
  const viewer = await requireViewer();
  if (!canManageJudging(viewer)) {
    await audit(viewer.id, "judging.denied", { type: "competition", detail: "Tried to manage judging without permission" });
    return { error: "You do not have permission to do that." };
  }
  const wait = limited(viewer);
  if (wait) return { error: wait };
  return { viewer };
}

function refresh() {
  revalidatePath("/judging", "layout");
}

export async function addJudge(_prev: JudgingState, formData: FormData): Promise<JudgingState> {
  const g = await manager();
  if ("error" in g) return g;
  const userId = String(formData.get("userId") ?? "");
  const user = userId
    ? await db.user.findFirst({ where: { id: userId, isActive: true, deletedAt: null }, select: { id: true, name: true } })
    : null;
  if (!user) return { error: "Pick an active person from the list." };
  const existing = await db.competitionJudge.findUnique({ where: { year_userId: { year: JUDGING_YEAR, userId } } });
  if (existing) return { error: `${user.name} is already a judge.` };
  await db.competitionJudge.create({ data: { year: JUDGING_YEAR, userId, addedById: g.viewer.id } });
  await audit(g.viewer.id, "judging.judge_added", { type: "user", id: userId, detail: `Added ${user.name} as a ${JUDGING_YEAR} judge` });
  refresh();
  return { ok: `${user.name} can now judge.` };
}

export async function removeJudge(_prev: JudgingState, formData: FormData): Promise<JudgingState> {
  const g = await manager();
  if ("error" in g) return g;
  const userId = String(formData.get("userId") ?? "");
  const removed = await db.competitionJudge.deleteMany({ where: { year: JUDGING_YEAR, userId } });
  if (!removed.count) return { error: "That person is not a judge." };
  await audit(g.viewer.id, "judging.judge_removed", { type: "user", id: userId, detail: `Removed a ${JUDGING_YEAR} judge` });
  refresh();
  return { ok: "Judge removed. Their scores are kept but no longer counted." };
}

export async function saveRubric(_prev: JudgingState, formData: FormData): Promise<JudgingState> {
  const g = await manager();
  if ("error" in g) return g;
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("rubric") ?? ""));
  } catch {
    return { error: "The rubric could not be read." };
  }
  const problem = rubricProblem(raw);
  const rubric = parseRubric(raw);
  if (problem || !rubric) return { error: problem ?? "The rubric is not valid." };

  const current = await loadJudging();
  if (sameRubric(current.rubric, rubric)) return { ok: "No changes to save." };
  const scoreCount = await countScores();
  if (scoreCount > 0 && formData.get("confirm") !== "on") {
    return { error: "Scores already exist. Tick the box to confirm that earlier scores may no longer match." };
  }
  await db.competitionJudging.upsert({
    where: { year: JUDGING_YEAR },
    create: { year: JUDGING_YEAR, rubric, open: current.open },
    update: { rubric },
  });
  await audit(g.viewer.id, "judging.rubric_saved", {
    type: "competition",
    detail: `Saved the ${JUDGING_YEAR} rubric (${rubric.length} criteria, ${scoreCount} scores already existed)`,
  });
  refresh();
  return { ok: "Rubric saved." };
}

export async function setJudgingOpen(_prev: JudgingState, formData: FormData): Promise<JudgingState> {
  const g = await manager();
  if ("error" in g) return g;
  const open = formData.get("open") === "1";
  const current = await loadJudging();
  await db.competitionJudging.upsert({
    where: { year: JUDGING_YEAR },
    create: { year: JUDGING_YEAR, rubric: current.rubric, open },
    update: { open },
  });
  await audit(g.viewer.id, open ? "judging.opened" : "judging.closed", {
    type: "competition",
    detail: `${open ? "Opened" : "Closed"} ${JUDGING_YEAR} judging`,
  });
  refresh();
  return { ok: open ? "Judging is open." : "Judging is closed." };
}

export async function saveScore(submissionId: string, _prev: JudgingState, formData: FormData): Promise<JudgingState> {
  const viewer = await requireViewer();
  if (!viewer.isActive || viewer.deletedAt) return { error: "You do not have permission to do that." };
  if (!(await isJudge(viewer.id))) {
    await audit(viewer.id, "judging.denied", { type: "competition", detail: "Tried to score without being a judge" });
    return { error: "You are not a judge for this year." };
  }
  const wait = limited(viewer);
  if (wait) return { error: wait };

  const { rubric, open } = await loadJudging();
  if (!open) return { error: "Judging is closed." };

  const submission = await db.competitionSubmission.findFirst({
    where: { id: submissionId, stage: "F", status: "final", team: { year: JUDGING_YEAR } },
    select: { id: true },
  });
  if (!submission) return { error: "That entry is not available to score." };

  const raw: Record<string, string> = {};
  for (const c of rubric) raw[c.id] = String(formData.get(`score:${c.id}`) ?? "");
  const checked = validateScores(rubric, raw);
  if (!checked.ok) return { error: checked.error };
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 4000) || null;
  const total = totalOf(rubric, checked.scores);

  await db.competitionScore.upsert({
    where: { submissionId_judgeUserId: { submissionId, judgeUserId: viewer.id } },
    create: { submissionId, judgeUserId: viewer.id, scores: checked.scores, total, comment },
    update: { scores: checked.scores, total, comment },
  });
  await audit(viewer.id, "judging.scored", { type: "competition_submission", id: submissionId, detail: `Scored an entry: ${total}` });
  revalidatePath("/judging", "layout");
  return { ok: `Saved. Your total is ${Number(total.toFixed(2))}.` };
}
