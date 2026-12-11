import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  accountFits,
  judgeSlip,
  parseExtracted,
  slipPrompt,
  type SlipExpected,
  type SlipExtracted,
} from "../src/lib/competition/slip-check-core";

// Fictional values only.
const expected: SlipExpected = {
  amount: 599,
  payeeName: "โรงเรียนสาธิตนานาชาติ สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง",
  bankName: "Siam Commercial Bank (SCB)",
  accountNumber: "088-260770-1",
  claimedAmount: "599",
  claimedDate: "2027-01-05",
  claimedTime: "14:05",
  claimedReference: "",
  payerName: "Test Payer",
};
const good: SlipExtracted = {
  isTransferSlip: true,
  amount: 599,
  currency: "THB",
  recipientName: "โรงเรียนสาธิตนานาชาติ สถาบัน...",
  recipientAccount: "xxx-x-x0770-x",
  senderName: "Test Payer",
  transferDate: "2027-01-05",
  transferTime: "14:05",
  reference: "202701051405ABC",
  editingSigns: [],
};

test("masked account numbers are matched digit by digit", () => {
  assert.equal(accountFits("088-260770-1", "088-260770-1"), true);
  assert.equal(accountFits("xxx-xx0770-x", "088-260770-1"), true);
  assert.equal(accountFits("xxx-xx0771-x", "088-260770-1"), false);
  assert.equal(accountFits("", "088-260770-1"), null);
  assert.equal(accountFits("x-6077-x", "088-260770-1"), true);
});

test("a consistent slip passes and every mismatch is named", () => {
  assert.deepEqual(judgeSlip(good, expected), { verdict: "looks_ok", reasons: [] });
  const bad = judgeSlip({ ...good, amount: 59, recipientAccount: "xxx-xx1234-x", editingSigns: ["The amount uses a different font."] }, expected);
  assert.equal(bad.verdict, "check_carefully");
  assert.equal(bad.reasons.length, 3);
  assert.match(bad.reasons.join(" "), /59 THB, not 599 THB/);
  assert.equal(judgeSlip({ ...good, recipientName: "Someone Else Co Ltd" }, expected).verdict, "check_carefully");
  assert.equal(judgeSlip({ ...good, transferDate: "2027-01-06" }, expected).verdict, "check_carefully");
  assert.equal(judgeSlip({ ...good, isTransferSlip: false }, expected).verdict, "not_a_slip");
});

test("Gemini's answer is parsed defensively", () => {
  assert.equal(parseExtracted("not json"), null);
  const x = parseExtracted(JSON.stringify({ isTransferSlip: true, amount: "599", editingSigns: ["a", 3, "b"] }));
  assert.ok(x);
  assert.equal(x.amount, null);
  assert.deepEqual(x.editingSigns, ["a", "b"]);
  assert.match(slipPrompt(expected), /599 THB/);
});

test("the slip check can never fail a registration", () => {
  const registration = readFileSync(new URL("../src/lib/applicant/registration.ts", import.meta.url), "utf8");
  // Scheduled after the response, with both outcomes swallowed, inside a try.
  assert.match(registration, /try \{\s*after\(\(\) => runSlipCheck\(createdId\)\.then\(\(\) => undefined, \(\) => undefined\)\);\s*\} catch/);
  const check = readFileSync(new URL("../src/lib/competition/slip-check.ts", import.meta.url), "utf8");
  // It never writes payment status.
  assert.doesNotMatch(check, /paymentStatus/);
  // The public entry point catches everything.
  assert.match(check, /export async function runSlipCheck[\s\S]*?try \{\s*outcome = await check\(teamId\);\s*\} catch/);
});
