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

/** Top entries overall that get the "finalist zone" marker. Visual only. */
export const FINALIST_ZONE = 25;

export type JudgingTrack = "internal" | "external";

export const criterionSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,40}$/, "Criterion ids use lowercase letters, numbers, - and _."),
  label: z.string().trim().min(1, "Every criterion needs a name.").max(120),
  description: z.string().trim().max(600).default(""),
  weight: z.number().int().min(1).max(100).optional(),
  max: z.number().int("Maximum score must be a whole number.").min(1).max(100),
});

export const rubricSchema = z
  .array(criterionSchema)
  .min(1, "Add at least one criterion.")
  .max(10, "Use at most 10 criteria.")
  .refine((list) => list.every((c) => c.weight == null) || (list.every((c) => c.weight != null) && list.reduce((sum, c) => sum + (c.weight ?? 0), 0) === 100), "Assign weights totaling 100% to all criteria or leave all weights empty.")
  .refine((list) => new Set(list.map((c) => c.id)).size === list.length, "Criterion ids must be unique.");

export type Criterion = z.infer<typeof criterionSchema>;
export type Rubric = Criterion[];

/** 2027 online judging rubric, in display order. */
export const DEFAULT_RUBRIC: Rubric = [
  { id: "novelty", label: "Novelty & Innovation", description: "Original thinking and evidence of a clinical need.", weight: 30, max: 9 },
  { id: "business", label: "Business Model & Commercial Viability", description: "Revenue, funding, regulation and route to market.", weight: 25, max: 9 },
  { id: "impact", label: "Effectiveness & Impact", description: "Measurable patient or health system benefits and potential to scale.", weight: 20, max: 9 },
  { id: "technology", label: "Technology Use", description: "Technical understanding and suitability for clinical deployment.", weight: 15, max: 9 },
  { id: "pitch", label: "Presentation", description: "A clear, well-paced video explaining the problem and solution within four minutes.", weight: 10, max: 9 },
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
  return rubric.reduce((sum, c) => sum + (Number.isFinite(scores[c.id]) ? scores[c.id] : 0) * (c.weight ?? c.max) / c.max, 0);
}

export function maxTotal(rubric: Rubric): number {
  return rubric.reduce((sum, c) => sum + (c.weight ?? c.max), 0);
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

export function compareEntries(a: RankEntry, b: RankEntry): number {
  const unscoredA = a.agg.judgeCount === 0;
  const unscoredB = b.agg.judgeCount === 0;
  if (unscoredA !== unscoredB) return unscoredA ? 1 : -1;
  if (b.agg.meanTotal !== a.agg.meanTotal) return b.agg.meanTotal - a.agg.meanTotal;
  for (const key of ["novelty", "business"]) {
    const difference = (b.agg.means[key] ?? 0) - (a.agg.means[key] ?? 0);
    if (difference) return difference;
  }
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

/** True for the top entries overall that have at least one score. Visual only. */
export function inFinalistZone(_track: JudgingTrack, index: number, entry: RankEntry): boolean {
  return entry.agg.judgeCount > 0 && index < FINALIST_ZONE;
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

/** One row per entry, ranked across both tracks. UTF-8 BOM and CRLF. */
export function buildJudgingCsv(
  rubric: Rubric,
  judges: CsvJudge[],
  entries: (RankEntry & { totals: Record<string, number> })[],
): string {
  const ranked = [...entries].sort(compareEntries);
  const header = [
    "Track",
    "Overall rank",
    "Team ID",
    "Team name",
    "Project title",
    "Judges",
    "Mean total",
    ...rubric.map((c) => `Mean: ${c.label} (max ${c.max})`),
    ...judges.map((j) => `Total: ${j.name}`),
  ];
  const rows: string[][] = [];
  ranked.forEach((entry, i) => {
    rows.push([
      entry.track,
      entry.agg.judgeCount ? String(i + 1) : "",
      entry.teamCode,
      entry.teamName,
      entry.title,
      String(entry.agg.judgeCount),
      entry.agg.judgeCount ? String(entry.agg.meanTotal) : "",
      ...rubric.map((c) => (entry.agg.judgeCount ? String(entry.agg.means[c.id] ?? 0) : "")),
      ...judges.map((j) => (j.id in entry.totals ? String(entry.totals[j.id]) : "")),
    ]);
  });
  return "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
