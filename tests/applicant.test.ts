/**
 * Applicant accounts: the access guard (an applicant can never be staff) and
 * the draft / submit rules. Pure, no database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  APPLICANT_COOKIE,
  DRAFT_LIMITS,
  MAX_APPLICATIONS_PER_ACCOUNT,
  STAFF_COOKIE,
  SUBMIT_CLAIM_STALE_MS,
  applicantSessionExpiry,
  applicantSessionUsable,
  canEditDraft,
  canStartApplication,
  canSubmit,
  claimIsStale,
  cookieKind,
  isApplicantPath,
  parseDraft,
  sanitizeDraft,
} from "../src/lib/applicant/rules";
import { SESSION_COOKIE } from "../src/lib/constants";
import { AGREED_CLOSES_AT, AGREED_OPENS_AT } from "../src/lib/competition/install";
import { availability } from "../src/lib/competition/server";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Access guard
// ---------------------------------------------------------------------------

test("the applicant cookie is not the staff cookie", () => {
  assert.equal(STAFF_COOKIE, SESSION_COOKIE);
  assert.notEqual(APPLICANT_COOKIE, SESSION_COOKIE);
});

test("an applicant cookie alone is never classed as staff", () => {
  assert.equal(cookieKind([APPLICANT_COOKIE]), "applicant");
  assert.equal(cookieKind([]), "none");
  assert.equal(cookieKind(["other"]), "none");
  assert.equal(cookieKind([STAFF_COOKIE]), "staff");
  assert.equal(cookieKind([APPLICANT_COOKIE, STAFF_COOKIE]), "staff");
});

test("staff authentication never reads applicant cookies or tables", () => {
  const staff = read("src/lib/session.ts");
  assert.ok(!/applicant/i.test(staff), "src/lib/session.ts must not mention applicants");
  assert.ok(!/applicant/i.test(read("src/lib/cookies.ts")));
  // getViewer reads exactly the staff cookie.
  assert.match(staff, /jar\.get\(SESSION_COOKIE\)/);
  assert.ok(!staff.includes("APPLICANT_COOKIE"));
});

test("the staff app shell resolves viewers only through getViewer and never imports applicant code", () => {
  const layout = read("src/app/(app)/layout.tsx");
  assert.match(layout, /const viewer = await getViewer\(\);\s*\n\s*if \(!viewer\) redirect\("\/login"\);/);
  assert.ok(!/applicant/i.test(layout));
});

test("no staff code imports the applicant modules", () => {
  const offenders: string[] = [];
  for (const file of walk(join(root, "src"))) {
    const rel = file.slice(root.length + 1).replaceAll("\\", "/");
    // Applicant code itself, and the places that deliberately wire it up.
    if (/applicant/i.test(rel) || rel === "src/app/page.tsx" || rel === "src/components/site/site-nav.tsx") continue;
    // The public submit and consent actions accept an "app:<id>" token from the portal.
    if (rel.startsWith("src/app/applications") || rel === "src/lib/actions/competition-public.ts" || rel === "src/lib/actions/competition-consent.ts") continue;
    if (/@\/lib\/applicant|@\/lib\/actions\/applicant|applicant-nav/.test(readFileSync(file, "utf8"))) offenders.push(rel);
  }
  assert.deepEqual(offenders, []);
});

test("applicant code never reads the staff session or user tables", () => {
  const files = walk(join(root, "src/lib/applicant")).concat(
    join(root, "src/lib/actions/applicant.ts"),
    walk(join(root, "src/app/applications")),
    walk(join(root, "src/app/applicant")),
  );
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.ok(!/db\.(user|session)\b/.test(text), `${file} touches staff tables`);
    // rules.ts only names the staff cookie so the guard can tell the two apart.
    if (file.endsWith(join("applicant", "rules.ts"))) continue;
    assert.ok(!/getViewer|STAFF_COOKIE|SESSION_COOKIE/.test(text), `${file} touches staff auth`);
  }
});

test("applicant tables have no relation to staff tables", () => {
  const schema = read("prisma/schema.prisma");
  const blocks = schema.match(/model Applicant\w+ \{[\s\S]*?\n\}/g) ?? [];
  assert.equal(blocks.length, 5);
  for (const block of blocks) {
    assert.ok(!/\b(User|Session|Invite|Department)\b\??\s+@relation/.test(block), block.split("\n")[0]);
    assert.ok(!/userId/.test(block));
  }
  const sql = read("prisma/migrations/20261130120000_applicant_accounts/migration.sql");
  assert.ok(!/REFERENCES `(users|sessions)`/.test(sql));
});

test("applicant routes are outside the staff (app) group", () => {
  assert.ok(isApplicantPath("/applications"));
  assert.ok(isApplicantPath("/applications/abc"));
  assert.ok(isApplicantPath("/applicant/login"));
  assert.ok(!isApplicantPath("/dashboard"));
  assert.ok(!isApplicantPath("/admin"));
  assert.ok(!isApplicantPath("/applicationsx"));
  for (const dir of ["applications", "applicant"]) {
    assert.ok(statSync(join(root, "src/app", dir)).isDirectory());
    assert.throws(() => statSync(join(root, "src/app/(app)", dir)));
  }
});

test("applicant sessions expire and can be revoked", () => {
  const now = Date.now();
  assert.equal(applicantSessionUsable(null, now), false);
  assert.equal(applicantSessionUsable({ expiresAt: new Date(now + 1000), revokedAt: null }, now), true);
  assert.equal(applicantSessionUsable({ expiresAt: new Date(now - 1), revokedAt: null }, now), false);
  assert.equal(applicantSessionUsable({ expiresAt: new Date(now + 1000), revokedAt: new Date() }, now), false);
  assert.ok(applicantSessionExpiry(now).getTime() > now);
});

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

test("a draft keeps only typed c_ answers", () => {
  const file = new File(["x"], "id.png");
  const out = sanitizeDraft([
    ["c_team_name", "Cool Team"],
    ["c_members.1", "4"],
    ["c_doc", file],
    ["company_website", "spam"],
    ["formId", "abc"],
    ["idempotencyKey", "k"],
    ["c_empty", ""],
    ["c_bad key", "no"],
    ["__proto__", "x"],
  ]);
  assert.deepEqual(out, { c_team_name: "Cool Team", "c_members.1": "4" });
});

test("a draft is bounded in key count, value size and total size", () => {
  const long = sanitizeDraft([["c_a", "x".repeat(DRAFT_LIMITS.maxValueChars + 50)]]);
  assert.equal(long.c_a.length, DRAFT_LIMITS.maxValueChars);

  const many = sanitizeDraft(Array.from({ length: 1000 }, (_, i) => [`c_k${i}`, "v"] as [string, string]));
  assert.equal(Object.keys(many).length, DRAFT_LIMITS.maxKeys);

  const big = sanitizeDraft(Array.from({ length: 50 }, (_, i) => [`c_k${i}`, "x".repeat(DRAFT_LIMITS.maxValueChars)] as [string, string]));
  const total = Object.values(big).reduce((n, v) => n + v.length, 0);
  assert.ok(total <= DRAFT_LIMITS.maxTotalChars);
});

test("parseDraft survives whatever the JSON column holds", () => {
  assert.deepEqual(parseDraft(null), {});
  assert.deepEqual(parseDraft([1, 2]), {});
  assert.deepEqual(parseDraft("text"), {});
  assert.deepEqual(parseDraft({ c_a: "1", c_b: 2, nope: "x" }), { c_a: "1" });
});

// ---------------------------------------------------------------------------
// Draft and submit gates
// ---------------------------------------------------------------------------

test("drafts can be edited and submitted only while registration is open", () => {
  const draft = { status: "draft", claimedAt: null };
  assert.deepEqual(canEditDraft(draft, "open"), { ok: true });
  assert.deepEqual(canSubmit(draft, "open"), { ok: true });
  for (const state of ["draft", "not_yet_open", "closed"] as const) {
    assert.equal(canEditDraft(draft, state).ok, false, state);
    assert.equal(canSubmit(draft, state).ok, false, state);
  }
});

test("a submitted application is read-only", () => {
  const submitted = { status: "submitted", claimedAt: null };
  assert.equal(canEditDraft(submitted, "open").ok, false);
  assert.equal(canSubmit(submitted, "open").ok, false);
});

test("an application mid-submit is locked, until the claim goes stale", () => {
  const now = Date.now();
  const fresh = { status: "submitting", claimedAt: new Date(now - 1000) };
  const stale = { status: "submitting", claimedAt: new Date(now - SUBMIT_CLAIM_STALE_MS - 1000) };
  assert.equal(canSubmit(fresh, "open", now).ok, false);
  assert.equal(canSubmit(stale, "open", now).ok, true);
  assert.equal(claimIsStale(null, now), true);
  assert.equal(claimIsStale(new Date(now), now), false);
});

test("starting an application needs an open form and room under the cap", () => {
  assert.equal(canStartApplication(0, "open").ok, true);
  assert.equal(canStartApplication(MAX_APPLICATIONS_PER_ACCOUNT, "open").ok, false);
  assert.equal(canStartApplication(0, "not_yet_open").ok, false);
  assert.equal(canStartApplication(0, "closed").ok, false);
});

test("the agreed opening time gates drafts and submit", () => {
  const workflow = (opensAt: Date, closesAt: Date) => ({
    id: "w",
    year: 2027,
    track: "external" as const,
    status: "published",
    opensAt,
    closesAt,
    stageHActive: false,
    version: 1,
    installKey: null,
    templateKey: "t",
  });
  const w = workflow(AGREED_OPENS_AT, AGREED_CLOSES_AT);
  const draft = { status: "draft", claimedAt: null };
  const before = availability(w, new Date(AGREED_OPENS_AT.getTime() - 1000));
  assert.equal(before, "not_yet_open");
  assert.equal(canEditDraft(draft, before).ok, false);
  assert.equal(canSubmit(draft, before).ok, false);
  const during = availability(w, new Date(AGREED_OPENS_AT.getTime() + 1000));
  assert.equal(canEditDraft(draft, during).ok, true);
  assert.equal(canSubmit(draft, during).ok, true);
  const after = availability(w, new Date(AGREED_CLOSES_AT.getTime() + 1000));
  assert.equal(canSubmit(draft, after).ok, false);
});
