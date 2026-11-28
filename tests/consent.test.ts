import { test } from "node:test";
import assert from "node:assert/strict";
import {
  consentPartState,
  consentRecipients,
  consentStatus,
  consentSummary,
  parseSignatureDataUrl,
  consentEntrySchema,
  SIGNATURE_MAX_BYTES,
} from "../src/lib/competition/consent";
import { consentEmail } from "../src/lib/competition/emails";
import { parseSettings } from "../src/lib/competition/schema";

const approved = parseSettings({ consentApproved: true, consentRound1Text: "R1 text", consentRound2Text: "R2 text" });

test("Part 1 opens only for accepted registrations with approved text", () => {
  assert.equal(consentPartState(1, approved, { registrationStatus: "accepted", finalist: false }).open, true);
  assert.equal(consentPartState(1, approved, { registrationStatus: "registered", finalist: false }).open, false);
  assert.equal(consentPartState(1, { ...approved, consentApproved: false }, { registrationStatus: "accepted", finalist: false }).open, false);
  assert.equal(consentPartState(1, { ...approved, consentRound1Text: " " }, { registrationStatus: "accepted", finalist: false }).open, false);
  assert.equal(consentPartState(1, approved, { registrationStatus: "withdrawn", finalist: false }).open, false);
});

test("Part 2 opens only for finalists", () => {
  assert.equal(consentPartState(2, approved, { registrationStatus: "accepted", finalist: true }).open, true);
  assert.equal(consentPartState(2, approved, { registrationStatus: "accepted", finalist: false }).open, false);
  assert.equal(consentPartState(2, approved, { registrationStatus: "rejected", finalist: true }).open, false);
  assert.equal(consentPartState(2, { ...approved, consentRound2Text: "" }, { registrationStatus: "accepted", finalist: true }).open, false);
});

function dataUrl(bytes: Uint8Array, type = "image/png") {
  return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}
function png(size: number) {
  const out = new Uint8Array(size).fill(7);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return out;
}

test("signature data URLs", () => {
  assert.equal(parseSignatureDataUrl(dataUrl(png(3000))).ok, true);
  assert.equal(parseSignatureDataUrl(dataUrl(png(3000), "image/jpeg")).ok, false);
  assert.equal(parseSignatureDataUrl(dataUrl(new Uint8Array(3000).fill(1))).ok, false); // not a PNG
  assert.equal(parseSignatureDataUrl(dataUrl(png(SIGNATURE_MAX_BYTES + 10))).ok, false); // too large
  assert.equal(parseSignatureDataUrl(dataUrl(png(300))).ok, false); // blank
  assert.equal(parseSignatureDataUrl("not a url").ok, false);
});

test("consent status counts signed members", () => {
  const payload = { members: { "1": { signedAt: "2027-01-01T00:00:00Z" }, "3": { signedAt: "2027-01-02T00:00:00Z" } } };
  const status = consentStatus(payload, 3);
  assert.equal(status.signedCount, 2);
  assert.deepEqual(status.perMember.map((m) => m.signed), [true, false, true]);
  assert.equal(consentStatus(undefined, 2).signedCount, 0);
  assert.equal(consentSummary([{ stage: "C1", payload }], 3, 1), "2 of 3");
  assert.equal(consentSummary([], 3, 2), "0 of 3");
});

test("recipients are lowercased and de-duplicated", () => {
  const answers = { "I-C1-05": "Lead@School.com", "I-C2-05": "second@school.com", "I-C3-05": "lead@school.com" };
  assert.deepEqual(consentRecipients("internal", 3, answers, "LEAD@school.com"), ["lead@school.com", "second@school.com"]);
  assert.deepEqual(consentRecipients("internal", 1, answers, "x@y.co"), ["x@y.co", "lead@school.com"]);
});

test("email builder escapes everything", () => {
  const mail = consentEmail(1, { teamCode: "internal01", teamName: `<b>"Bad"</b> & co` }, `https://x.test/?a=1&b="2"`, "2027-02-01");
  assert.ok(!mail.html.includes("<b>"));
  assert.ok(mail.html.includes("&lt;b&gt;"));
  assert.ok(mail.html.includes("&amp;b=&quot;2&quot;"));
  assert.ok(mail.subject.includes("Round 1"));
  assert.ok(mail.text.includes("https://x.test/?a=1&b=\"2\""));
  assert.ok(consentEmail(2, { teamCode: "a", teamName: "b" }, "https://x.test").subject.includes("Round 2"));
});

test("guardian entry validation", () => {
  const ok = { guardianName: "Somchai Jai", relationship: "Father", guardianPhone: "+66 81 234 5678", guardianEmail: "A@B.co", agreed: true };
  assert.equal(consentEntrySchema.safeParse(ok).success, true);
  assert.equal(consentEntrySchema.safeParse({ ...ok, guardianPhone: "abc" }).success, false);
  assert.equal(consentEntrySchema.safeParse({ ...ok, guardianEmail: "nope" }).success, false);
  assert.equal(consentEntrySchema.safeParse({ ...ok, agreed: false }).success, false);
});
