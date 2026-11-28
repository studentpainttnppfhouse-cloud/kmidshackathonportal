import { z } from "zod";
import { csvCell } from "@/lib/forms-schema";

/**
 * Round 1 judging: the rubric, score checks, averages and ranking.
 *
 * Everything here is pure so it can be tested without a database. Judges see
 * only the entry (title, language, video length, Drive link), never who the
 * team is, so nothing from the registration reaches this file.
 */

export const JUDGING_YEAR = 2027;

/** Top entries per track that get the "finalist zone" marker. Visual only. */
export const FINALIST_ZONE = { internal: 3, external: 20 } as const;

export type JudgingTrack = "internal" | "external";

export const criterionSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,40}$/, "Criterion ids use lowercase letters, numbers, - and _."),
  label: z.string().trim().min(1, "Every criterion needs a name.").max(120),
  description: z.string().trim().max(600).default(""),
  max: z.number().int("Maximum score must be a whole number.").min(1).max(100),
});

export const rubricSchema = z
  .array(criterionSchema)
  .min(1, "Add at least one criterion.")
  .max(10, "Use at most 10 criteria.")
  .refine((list) => new Set(list.map((c) => c.id)).size === list.length, "Criterion ids must be unique.");

export type Criterion = z.infer<typeof criterionSchema>;
export type Rubric = Criterion[];

/**
 * PLACEHOLDER rubric. Replace it with the published judging rubric on the
 * Judging management page before judging opens.
 */
export const DEFAULT_RUBRIC: Rubric = [
  { id: "problem", label: "Problem and who it affects", description: "Is the problem clear, real and worth solving?", max: 10 },
  { id: "solution", label: "Solution and originality", description: "Is the idea a fresh and sensible answer to the problem?", max: 10 },
  { id: "feasibility", label: "Feasibility and use of technology", description: "Could this be built and does it use technology well?", max: 10 },
  { id: "impact", label: "Impact and evidence", description: "Is there evidence the solution would help people?", max: 10 },
  { id: "pitch", label: "Pitch quality: video, deck and brief", description: "Is the entry clear, organised and convincing?", max: 10 },
];

/** A valid rubric or null. */
export function parseRubric(raw: unknown): Rubric | null {
  const parsed = rubricSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The first problem with a rubric, in plain words, or null. */
export function rubricProblem(raw: unknown): string | null {
  const parsed = rubricSchema.safeParse(raw);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "The rubric is not valid.");
}

export function sameRubric(a: Rubric, b: Rubric): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export type Scores = Record<string, number>;

/** Every criterion present, each a whole number from 0 to its maximum. */
export function validateScores(
  rubric: Rubric,
  raw: unknown,
): { ok: true; scores: Scores } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Enter a score for every criterion." };
  const input = raw as Record<string, unknown>;
  const scores: Scores = {};
  for (const criterion of rubric) {
    const value = input[criterion.id];
    if (value === undefined || value === null || value === "") {
      return { ok: false, error: `Enter a score for "${criterion.label}".` };
    }
    const n = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > criterion.max) {
      return { ok: false, error: `"${criterion.label}" must be a whole number from 0 to ${criterion.max}.` };
    }
    scores[criterion.id] = n;
  }
  return { ok: true, scores };
}

export function totalOf(rubric: Rubric, scores: Scores): number {
  return rubric.reduce((sum, c) => sum + (Number.isFinite(scores[c.id]) ? scores[c.id] : 0), 0);
}

export function maxTotal(rubric: Rubric): number {
  return rubric.reduce((sum, c) => sum + c.max, 0);
}

export type Aggregate = {
  judgeCount: number;
  meanTotal: number;
  /** Mean per criterion id. */
  means: Record<string, number>;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Judge count, mean total and mean per criterion for one entry. */
export function aggregate(rubric: Rubric, rows: { scores: Scores; total: number }[]): Aggregate {
  const judgeCount = rows.length;
  const means: Record<string, number> = {};
  for (const c of rubric) {
    const values = rows.map((r) => r.scores[c.id]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    means[c.id] = values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : 0;
  }
  const meanTotal = judgeCount ? round2(rows.reduce((s, r) => s + r.total, 0) / judgeCount) : 0;
  return { judgeCount, meanTotal, means };
}

export type RankEntry = {
  submissionId: string;
  teamCode: string;
  teamName: string;
  track: JudgingTrack;
  title: string;
  agg: Aggregate;
};

function compareEntries(a: RankEntry, b: RankEntry): number {
  const unscoredA = a.agg.judgeCount === 0;
  const unscoredB = b.agg.judgeCount === 0;
  if (unscoredA !== unscoredB) return unscoredA ? 1 : -1;
  if (b.agg.meanTotal !== a.agg.meanTotal) return b.agg.meanTotal - a.agg.meanTotal;
  return a.teamCode.localeCompare(b.teamCode, "en", { numeric: true });
}

/** Internal and external lists, best mean total first, ties by team ID. Unscored entries go last. */
export function rankByTrack(entries: RankEntry[]): { internal: RankEntry[]; external: RankEntry[] } {
  const sorted = [...entries].sort(compareEntries);
  return {
    internal: sorted.filter((e) => e.track === "internal"),
    external: sorted.filter((e) => e.track === "external"),
  };
}

/** True for the top entries of a track that have at least one score. Visual only. */
export function inFinalistZone(track: JudgingTrack, index: number, entry: RankEntry): boolean {
  return entry.agg.judgeCount > 0 && index < FINALIST_ZONE[track];
}

// ---------------------------------------------------------------------------
// What a judge sees of an entry
// ---------------------------------------------------------------------------

export type EntryDetails = {
  title: string;
  language: string;
  videoLength: string;
  driveUrl: string | null;
};

/** Only the project fields. Never members, schools or contact details. */
export function entryDetails(track: JudgingTrack, answers: Record<string, unknown> | null | undefined): EntryDetails {
  const p = track === "internal" ? "I" : "E";
  const text = (key: string) => {
    const v = answers?.[`${p}-${key}`];
    return typeof v === "string" ? v.trim() : "";
  };
  const drive = text("F05");
  return {
    title: text("F03"),
    language: text("F04"),
    videoLength: text("F06"),
    driveUrl: /^https:\/\//i.test(drive) ? drive : null,
  };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export type CsvJudge = { id: string; name: string };

/** One row per entry, internal first then external, each ranked. UTF-8 BOM and CRLF. */
export function buildJudgingCsv(
  rubric: Rubric,
  judges: CsvJudge[],
  entries: (RankEntry & { totals: Record<string, number> })[],
): string {
  const ranked = rankByTrack(entries);
  const byId = new Map(entries.map((e) => [e.submissionId, e]));
  const header = [
    "Track",
    "Rank in track",
    "Team ID",
    "Team name",
    "Project title",
    "Judges",
    "Mean total",
    ...rubric.map((c) => `Mean: ${c.label} (max ${c.max})`),
    ...judges.map((j) => `Total: ${j.name}`),
  ];
  const rows: string[][] = [];
  for (const list of [ranked.internal, ranked.external]) {
    list.forEach((entry, i) => {
      const full = byId.get(entry.submissionId)!;
      rows.push([
        entry.track,
        entry.agg.judgeCount ? String(i + 1) : "",
        entry.teamCode,
        entry.teamName,
        entry.title,
        String(entry.agg.judgeCount),
        entry.agg.judgeCount ? String(entry.agg.meanTotal) : "",
        ...rubric.map((c) => (entry.agg.judgeCount ? String(entry.agg.means[c.id] ?? 0) : "")),
        ...judges.map((j) => (j.id in full.totals ? String(full.totals[j.id]) : "")),
      ]);
    });
  }
  return "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
