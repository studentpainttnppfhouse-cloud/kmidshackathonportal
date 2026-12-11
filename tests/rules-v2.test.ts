import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown } from "../src/lib/markdown";
import { approvedLaunch, withV2Settings, updateWording } from "../src/lib/competition/upgrade-v2";
import { unresolvedSettings } from "../src/lib/competition/schema";
import { DEFAULT_RUBRIC, compareEntries, totalOf, type RankEntry } from "../src/lib/competition/judging";

test("both tracks show readable rules and require review of the privacy draft", () => {
  for (const track of ["internal", "external"] as const) {
    const s = withV2Settings(track, {});
    const html = renderMarkdown(s.rulesContent, { breaks: false });
    assert.doesNotMatch(html, /forms\.gle|JJTrhBLV74cLZ9Y99/);
    assert.match(html, /Consent is signed in the portal/);
    assert.match(html, /Judging Criteria/);
    assert.doesNotMatch(html, /On-site judging rubric|Online judging rubric|[0-9] points/i);
    assert.equal(html.match(/Prize to be announced/g)?.length, 4);
    assert.match(s.privacyContent, /support@kmidshackportal.com/);
    const issues = unresolvedSettings(track, s, { opensAt: null, closesAt: null });
    assert.ok(issues.some(i => i.key === "privacy" && i.blocksPublish));
    assert.ok(!issues.some(i => ["rules", "paymentMethod", "rubricUrl"].includes(i.key)));
    assert.equal(s.accountNumber, track === "external" ? "088-260770-1" : "");
    assert.equal(s.paymentQr, track === "external" ? "/kmids-scb-2027.jpg" : "");
    const approved = { ...s, privacyPending: false, privacyContent: "Reviewed text" };
    assert.deepEqual(withV2Settings(track, approved), approved);
  }
});

test("the upgrade preserves custom copy and never mixes payment destinations", () => {
  const s = withV2Settings("external", { accountNumber: "existing", privacyUrl: "https://example.com/privacy" });
  assert.equal(s.paymentQr, "");
  assert.equal(s.privacyPending, false);
  const upgraded = updateWording({ title: "School event", size: "1 to 4", type: "member_count", options: ["1", "2", "3", "4"] });
  assert.deepEqual(upgraded, { title: "School event", size: "2 to 4", type: "member_count", options: ["2", "3", "4"] });
  assert.deepEqual(updateWording(upgraded), upgraded);
});

test("existing form rules and saved podium entries hide all prize amounts but preserve the fee", () => {
  const rulesContent = "599 THB per team. Awards · 7,000 THB, 3,500 THB, 2,000 THB, 1,000 THB. Total 13,500 THB.";
  const settings = withV2Settings("external", { v2Applied: true, rulesContent });
  assert.equal(settings.rulesContent.match(/Prize to be announced/g)?.length, 5);
  assert.match(settings.rulesContent, /599 THB per team/);
  const saved = { type: "prizes", items: [{ value: "7,000 THB" }, { value: "XXXX" }] };
  assert.deepEqual(updateWording(saved), { type: "prizes", items: [{ value: "TBA" }, { value: "TBA" }] });
});

test("V2 scores use percentages and break ties by novelty then business", () => {
  assert.equal(totalOf(DEFAULT_RUBRIC, { novelty: 9 }), 30);
  assert.equal(totalOf(DEFAULT_RUBRIC, { novelty: 9, business: 9, technology: 9, impact: 9, pitch: 9 }), 100);
  const entry = (teamCode: string, novelty: number, business: number): RankEntry => ({
    submissionId: teamCode, teamCode, teamName: teamCode, track: "internal", title: "",
    agg: { judgeCount: 4, meanTotal: 80, means: { novelty, business } },
  });
  const ranked = [entry("A", 7, 9), entry("B", 8, 5), entry("C", 8, 6)].sort(compareEntries);
  assert.deepEqual(ranked.map(e => e.teamCode), ["C", "B", "A"]);
});

test("the saved How it works step advances 25 teams without changing other sections", () => {
  const old = "Finalists are announced on 8 March 2027 and confirm by 17 March 2027. The top 23 teams overall advance.";
  const timeline = "The top 23 teams overall go through.";
  const updated = updateWording([old, timeline]) as string[];
  assert.match(updated[0], /top 25 teams/);
  assert.match(updated[1], /top 25 teams/);
  assert.deepEqual(updateWording(updated), updated);
});

import { finalistWindow } from "../src/lib/competition/finalist-window";
test("finalist confirmation spans March 8 through March 17 Bangkok time", () => {
  assert.equal(finalistWindow(Date.parse("2027-03-07T16:59:59Z")), "before");
  assert.equal(finalistWindow(Date.parse("2027-03-07T17:00:00Z")), "open");
  assert.equal(finalistWindow(Date.parse("2027-03-17T16:59:59Z")), "open");
  assert.equal(finalistWindow(Date.parse("2027-03-17T17:00:00Z")), "closed");
});

test("launch approval is restricted to the reviewed notice and installed tracks", () => {
  for (const track of ["internal","external"] as const) {
    const text = withV2Settings(track, {}).privacyContent;
    const key = "2027:" + track + ":round1-2027";
    assert.equal(approvedLaunch(track, key, text), true);
    assert.equal(approvedLaunch(track, null, text), false);
    assert.equal(approvedLaunch(track, key, text + " changed"), false);
  }
});
