import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RUBRIC,
  aggregate,
  buildJudgingCsv,
  entryDetails,
  inFinalistZone,
  maxTotal,
  parseRubric,
  rankByTrack,
  totalOf,
  validateScores,
  type RankEntry,
} from "../src/lib/competition/judging";

const entry = (id: string, track: "internal" | "external", code: string, totals: number[]): RankEntry => ({
  submissionId: id,
  teamCode: code,
  teamName: `Team ${code}`,
  track,
  title: `Project ${code}`,
  agg: aggregate(
    DEFAULT_RUBRIC,
    totals.map((t) => ({ scores: { novelty: t / 5 }, total: t })),
  ),
});

test("default rubric is valid with five criteria out of 100", () => {
  assert.equal(parseRubric(DEFAULT_RUBRIC)?.length, 5);
  assert.equal(maxTotal(DEFAULT_RUBRIC), 100);
});

test("parseRubric rejects empty, too long, duplicate and bad max", () => {
  assert.equal(parseRubric([]), null);
  assert.equal(parseRubric(Array.from({ length: 11 }, (_, i) => ({ id: `c${i}`, label: "x", description: "", max: 5 }))), null);
  const c = { id: "a", label: "A", description: "", max: 5 };
  assert.equal(parseRubric([c, c]), null);
  assert.equal(parseRubric([{ ...c, max: 0 }]), null);
  assert.equal(parseRubric([{ ...c, max: 101 }]), null);
  assert.equal(parseRubric([{ ...c, max: 2.5 }]), null);
  assert.ok(parseRubric([c]));
});

test("validateScores needs every criterion as an integer within range", () => {
  const ok = validateScores(DEFAULT_RUBRIC, { novelty: "9", business: 0, technology: 5, impact: "7", pitch: 3 });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.ok(Math.abs(totalOf(DEFAULT_RUBRIC, ok.scores) - 515 / 9) < 1e-9);
  assert.equal(validateScores(DEFAULT_RUBRIC, { novelty: 1 }).ok, false);
  assert.equal(validateScores(DEFAULT_RUBRIC, { novelty: 11, business: 0, technology: 0, impact: 0, pitch: 0 }).ok, false);
  assert.equal(validateScores(DEFAULT_RUBRIC, { novelty: -1, business: 0, technology: 0, impact: 0, pitch: 0 }).ok, false);
  assert.equal(validateScores(DEFAULT_RUBRIC, { novelty: 1.5, business: 0, technology: 0, impact: 0, pitch: 0 }).ok, false);
  assert.equal(validateScores(DEFAULT_RUBRIC, null).ok, false);
});

test("aggregate averages totals and criteria", () => {
  const a = aggregate(DEFAULT_RUBRIC, [
    { scores: { novelty: 10, business: 5 }, total: 30 },
    { scores: { novelty: 6, business: 5 }, total: 20 },
  ]);
  assert.equal(a.judgeCount, 2);
  assert.equal(a.meanTotal, 25);
  assert.equal(a.means.novelty, 8);
  assert.equal(aggregate(DEFAULT_RUBRIC, []).meanTotal, 0);
});

test("rankByTrack splits tracks, sorts by mean, breaks ties by team ID, unscored last", () => {
  const r = rankByTrack([
    entry("1", "internal", "internal02", [40]),
    entry("2", "internal", "internal01", [40]),
    entry("3", "internal", "internal03", []),
    entry("4", "internal", "internal04", [45]),
    entry("5", "external", "external01", [10]),
  ]);
  assert.deepEqual(r.internal.map((e) => e.teamCode), ["internal04", "internal01", "internal02", "internal03"]);
  assert.deepEqual(r.external.map((e) => e.teamCode), ["external01"]);
  assert.equal(inFinalistZone("internal", 0, r.internal[0]), true);
  assert.equal(inFinalistZone("internal", 3, r.internal[3]), false);
  assert.equal(inFinalistZone("internal", 2, r.internal[3]), false);
});

test("entryDetails reads only project fields and rejects non-https links", () => {
  const d = entryDetails("external", {
    "E-F03": " Title ",
    "E-F04": "Thai",
    "E-F05": "https://drive.google.com/x",
    "E-F06": "02:30",
    "E-C1-01": "Secret Name",
  });
  assert.deepEqual(d, { title: "Title", language: "Thai", videoLength: "02:30", driveUrl: "https://drive.google.com/x" });
  assert.equal(entryDetails("internal", { "I-F05": "javascript:alert(1)" }).driveUrl, null);
  assert.equal(entryDetails("internal", undefined).title, "");
});

test("judging CSV has BOM, CRLF, guards formulas and one column per judge", () => {
  const e = { ...entry("1", "internal", "internal01", [40]), teamName: "=BAD", totals: { j1: 40 } };
  const csv = buildJudgingCsv(DEFAULT_RUBRIC, [{ id: "j1", name: "Judge One" }, { id: "j2", name: "Judge Two" }], [e]);
  assert.ok(csv.startsWith("﻿"));
  assert.ok(csv.includes("\r\n"));
  assert.ok(csv.includes(`"'=BAD"`));
  const header = csv.split("\r\n")[0];
  assert.ok(header.includes("Total: Judge One") && header.includes("Total: Judge Two"));
  const row = csv.split("\r\n")[1];
  assert.ok(row.endsWith(`"40",""`));
});
