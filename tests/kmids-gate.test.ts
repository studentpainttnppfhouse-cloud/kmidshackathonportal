import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXTERNAL_PATH,
  GATE_PATH,
  INTERNAL_CONFIRMED_PATH,
  KMIDS_WARNING,
  externalReason,
  gateStep,
  internalStartAllowed,
} from "../src/lib/competition/kmids-gate";

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the two questions come one at a time and only Yes + Yes reaches internal", () => {
  assert.equal(gateStep(null, null), "student");
  assert.equal(gateStep("yes", null), "team");
  assert.equal(gateStep("yes", "yes"), "internal");
  assert.equal(gateStep("yes", "no"), "external");
  // A No to the first question ends it; the second is never asked.
  assert.equal(gateStep("no", null), "external");
  assert.equal(gateStep("no", "yes"), "external");
  assert.match(externalReason("no", null) ?? "", /only for KMIDS students/);
  assert.match(externalReason("yes", "no") ?? "", /every member is a KMIDS student/);
  assert.equal(externalReason("yes", "yes"), null);
  assert.equal(EXTERNAL_PATH, "/register/external");
  assert.match(INTERNAL_CONFIRMED_PATH, /^\/applications\?track=internal/);
  assert.match(KMIDS_WARNING, /disqualified immediately/);
  assert.doesNotMatch(KMIDS_WARNING, /—/);
});

test("the server only starts an internal draft after both answers are yes", () => {
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return f;
  };
  assert.equal(internalStartAllowed(form({ track: "internal", kmidsStudent: "yes", kmidsTeam: "yes" })), true);
  assert.equal(internalStartAllowed(form({ track: "internal", kmidsStudent: "yes" })), false);
  assert.equal(internalStartAllowed(form({ track: "internal", kmidsStudent: "yes", kmidsTeam: "no" })), false);
  assert.equal(internalStartAllowed(form({ track: "internal" })), false);
  // The check sits before the draft is created, and sends people to external.
  const action = src("src/lib/actions/applicant.ts");
  const guard = action.indexOf('if (track === "internal" && !internalStartAllowed(data)) redirect(`${APPLICATIONS_PATH}?track=external&error=kmids`)');
  assert.ok(guard > 0);
  assert.ok(guard < action.indexOf("tx.applicantApplication.create"));
});

test("internal entry points all go through the questions", () => {
  // The homepage internal button and the printed /register/internal link.
  assert.match(src("src/components/site/site-view.tsx"), /card=\{\{ \.\.\.s\.internal, points: INTERNAL_POINTS \}\}\s*href=\{GATE_PATH\}/);
  assert.match(src("src/app/register/[track]/page.tsx"), /if \(track === "internal"\) redirect\(GATE_PATH\)/);
  assert.equal(GATE_PATH, "/register/check");
  // My application: the internal Start button only exists after Yes + Yes.
  const gate = src("src/components/kmids-gate.tsx");
  assert.match(gate, /name=\{CONFIRM_FIELDS\.student\} value="yes"/);
  assert.match(gate, /animation|kg-warning/);
  assert.match(src("src/components/kmids-gate.css"), /prefers-reduced-motion[\s\S]*kg-warning::after[\s\S]*animation: none/);
});

test("the internal track is never described as free", () => {
  const view = src("src/components/site/site-view.tsx");
  // External first, then a compact internal box with no price line.
  assert.ok(view.indexOf("card={s.external}") < view.indexOf("card={{ ...s.internal"));
  assert.match(view, /\{compact \? null : <Price value=\{card\.price\} \/>\}/);
  assert.match(view, /const INTERNAL_POINTS = \["Teams made up entirely of KMIDS students\."\];/);
  for (const file of [
    "src/lib/site/content.ts",
    "src/components/kmids-gate.tsx",
    "src/app/register/check/page.tsx",
    "src/app/applications/track-chooser.tsx",
    "src/app/applications/dashboard.tsx",
  ]) {
    assert.doesNotMatch(src(file), /\bfree\b|no ID uploads|no fee/i, file);
  }
});
