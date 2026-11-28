import "server-only";
import { db } from "@/lib/db";
import {
  DEFAULT_RUBRIC,
  JUDGING_YEAR,
  aggregate,
  entryDetails,
  parseRubric,
  rankByTrack,
  type Aggregate,
  type EntryDetails,
  type JudgingTrack,
  type Rubric,
  type Scores,
} from "@/lib/competition/judging";

/** Server-side loading for judging. Nothing here reads registration data. */

export async function loadJudging(year = JUDGING_YEAR): Promise<{ rubric: Rubric; open: boolean; saved: boolean }> {
  const row = await db.competitionJudging.findUnique({ where: { year } });
  if (!row) return { rubric: DEFAULT_RUBRIC, open: false, saved: false };
  return { rubric: parseRubric(row.rubric) ?? DEFAULT_RUBRIC, open: row.open, saved: true };
}

export async function isJudge(userId: string, year = JUDGING_YEAR): Promise<boolean> {
  const row = await db.competitionJudge.findUnique({ where: { year_userId: { year, userId } }, select: { id: true } });
  return Boolean(row);
}

export type JudgingEntry = {
  submissionId: string;
  teamCode: string;
  teamName: string;
  track: JudgingTrack;
  details: EntryDetails;
};

/** Final Round 1 entries from both tracks. Only fields a judge may see. */
export async function loadEntries(year = JUDGING_YEAR): Promise<JudgingEntry[]> {
  const rows = await db.competitionSubmission.findMany({
    where: { stage: "F", status: "final", team: { year } },
    select: {
      id: true,
      payload: true,
      team: { select: { teamCode: true, teamName: true, track: true } },
    },
  });
  return rows
    .map((row) => {
      const track: JudgingTrack = row.team.track === "external" ? "external" : "internal";
      const answers = (row.payload as { answers?: Record<string, unknown> } | null)?.answers;
      return {
        submissionId: row.id,
        teamCode: row.team.teamCode,
        teamName: row.team.teamName,
        track,
        details: entryDetails(track, answers),
      };
    })
    .sort((a, b) => a.teamCode.localeCompare(b.teamCode, "en", { numeric: true }));
}

export async function loadEntry(submissionId: string, year = JUDGING_YEAR): Promise<JudgingEntry | null> {
  const row = await db.competitionSubmission.findFirst({
    where: { id: submissionId, stage: "F", status: "final", team: { year } },
    select: { id: true, payload: true, team: { select: { teamCode: true, teamName: true, track: true } } },
  });
  if (!row) return null;
  const track: JudgingTrack = row.team.track === "external" ? "external" : "internal";
  const answers = (row.payload as { answers?: Record<string, unknown> } | null)?.answers;
  return {
    submissionId: row.id,
    teamCode: row.team.teamCode,
    teamName: row.team.teamName,
    track,
    details: entryDetails(track, answers),
  };
}

export type JudgeInfo = { id: string; name: string; email: string };

export async function loadJudges(year = JUDGING_YEAR): Promise<JudgeInfo[]> {
  const rows = await db.competitionJudge.findMany({ where: { year }, orderBy: { createdAt: "asc" } });
  const users = await db.user.findMany({
    where: { id: { in: rows.map((r) => r.userId) } },
    select: { id: true, name: true, nickname: true, email: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  return rows.map((r) => {
    const u = byId.get(r.userId);
    return { id: r.userId, name: u ? u.nickname || u.name : "Removed user", email: u?.email ?? "" };
  });
}

/** Results across all entries, counting only people who are judges now. */
export async function loadResults(year = JUDGING_YEAR) {
  const [{ rubric }, judges, entries] = await Promise.all([loadJudging(year), loadJudges(year), loadEntries(year)]);
  const judgeIds = new Set(judges.map((j) => j.id));
  const scores = await db.competitionScore.findMany({
    where: { submissionId: { in: entries.map((e) => e.submissionId) } },
    select: { submissionId: true, judgeUserId: true, scores: true, total: true },
  });
  const bySubmission = new Map<string, { judgeUserId: string; scores: Scores; total: number }[]>();
  for (const s of scores) {
    if (!judgeIds.has(s.judgeUserId)) continue;
    const list = bySubmission.get(s.submissionId) ?? [];
    list.push({ judgeUserId: s.judgeUserId, scores: s.scores as Scores, total: s.total });
    bySubmission.set(s.submissionId, list);
  }
  const full = entries.map((e) => {
    const rows = bySubmission.get(e.submissionId) ?? [];
    const agg: Aggregate = aggregate(rubric, rows);
    return {
      submissionId: e.submissionId,
      teamCode: e.teamCode,
      teamName: e.teamName,
      track: e.track,
      title: e.details.title,
      agg,
      totals: Object.fromEntries(rows.map((r) => [r.judgeUserId, r.total])) as Record<string, number>,
    };
  });
  return { rubric, judges, entries: full, ranked: rankByTrack(full) };
}

export async function countScores(year = JUDGING_YEAR): Promise<number> {
  const entries = await db.competitionSubmission.findMany({
    where: { stage: "F", status: "final", team: { year } },
    select: { id: true },
  });
  return db.competitionScore.count({ where: { submissionId: { in: entries.map((e) => e.id) } } });
}
