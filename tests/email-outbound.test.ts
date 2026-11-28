import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { canAdvance, verifySvix } from "../src/lib/email/resend";
import { applyTokens, messageIdHeader, renderEmail, replyToAddress, subjectWithTokens } from "../src/lib/email/render";
import { dedupeRecipients, extractTeamRecipients, filterSuppressed, parseAddresses } from "../src/lib/email/recipients";
import { backoffMs } from "../src/lib/email/outbox";
import { deriveIdempotencyKey, newReplyToken, signUnsubscribeToken, verifyUnsubscribeToken } from "../src/lib/email/tokens";

const SECRET_BYTES = Buffer.from("test-secret-bytes-1234567890");
const SECRET = `whsec_${SECRET_BYTES.toString("base64")}`;

function sign(id: string, ts: number, body: string, key = SECRET_BYTES): string {
  return `v1,${createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64")}`;
}

test("svix: a valid signature passes", () => {
  const now = 1_800_000_000;
  const body = '{"type":"email.delivered"}';
  assert.equal(verifySvix(body, { id: "msg_1", timestamp: String(now), signature: sign("msg_1", now, body) }, SECRET, now), true);
});

test("svix: wrong secret, tampered body and stale timestamp fail", () => {
  const now = 1_800_000_000;
  const body = "{}";
  const good = sign("msg_1", now, body);
  assert.equal(verifySvix(body, { id: "msg_1", timestamp: String(now), signature: sign("msg_1", now, body, Buffer.from("other")) }, SECRET, now), false);
  assert.equal(verifySvix("{ }", { id: "msg_1", timestamp: String(now), signature: good }, SECRET, now), false);
  assert.equal(verifySvix(body, { id: "msg_1", timestamp: String(now), signature: good }, SECRET, now + 301), false);
  assert.equal(verifySvix(body, { id: "msg_1", timestamp: String(now), signature: good }, SECRET, now - 301), false);
  assert.equal(verifySvix(body, { id: null, timestamp: String(now), signature: good }, SECRET, now), false);
});

test("svix: any of several signatures may match", () => {
  const now = 1_800_000_000;
  const body = "{}";
  const header = `v1,AAAA ${sign("m", now, body)} v2,zzzz`;
  assert.equal(verifySvix(body, { id: "m", timestamp: String(now), signature: header }, SECRET, now), true);
});

test("status never moves backwards", () => {
  assert.equal(canAdvance("sent", "delivered"), true);
  assert.equal(canAdvance("delivered", "sent"), false);
  assert.equal(canAdvance("delivered", "delayed"), false);
  assert.equal(canAdvance("delayed", "delivered"), true);
  assert.equal(canAdvance("delivered", "bounced"), true);
  assert.equal(canAdvance("bounced", "delivered"), false);
  assert.equal(canAdvance("sent", "sent"), false);
  assert.equal(canAdvance("sending", "sent"), true);
  assert.equal(canAdvance("sent", "nonsense"), false);
});

test("personalization is escaped and never injects markup", () => {
  const { html } = renderEmail({ markdown: "Hi {{name}}, team {{team}}.", personalization: { name: "<script>alert(1)</script>", team: "A & B" }, footer: "conversation" });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("A &amp; B"));
});

test("personalization: unknown tokens stay, missing values are sensible, markdown markers are neutralised", () => {
  assert.equal(applyTokens("{{other}} {{name}}", {}), "{{other}} there");
  assert.equal(applyTokens("[{{team}}]", { team: null }), "[]");
  assert.equal(applyTokens("{{name}}", { name: "**bold**" }), "bold");
  assert.equal(subjectWithTokens("Hello {{teamCode}}\nx", { teamCode: "internal01" }), "Hello internal01 x");
});

test("footers", () => {
  assert.ok(renderEmail({ markdown: "x", footer: "automated" }).text.includes("support@kmidshackportal.com"));
  const bulk = renderEmail({ markdown: "x", footer: "bulk", unsubscribeUrl: "https://p.example/u?t=a.b" });
  assert.ok(bulk.html.includes("https://p.example/u?t=a.b"));
  assert.ok(bulk.text.includes("https://p.example/u?t=a.b"));
  assert.equal(messageIdHeader("abc"), "<m.abc@kmidshackportal.com>");
  assert.equal(replyToAddress("tok"), "support+tok@kmidshackportal.com");
});

test("recipients: addresses validated, lowercased, deduped", () => {
  const r = parseAddresses(["A@x.com", "a@x.com", "bad", " b@y.org "]);
  assert.deepEqual(r.valid, ["a@x.com", "b@y.org"]);
  assert.deepEqual(r.invalid, ["bad"]);
});

test("recipients: team members and representative are extracted and deduped", () => {
  const team = {
    id: "t1",
    track: "internal",
    teamCode: "internal01",
    teamName: "Team One",
    memberCount: 2,
    representativeEmail: "Lead@school.ac.th",
    registration: { "I-C1-01": "Lead Person", "I-C1-05": "lead@school.ac.th", "I-C2-01": "Second", "I-C2-05": "second@school.ac.th", "I-C3-05": "ignored@x.com" },
  };
  const out = extractTeamRecipients(team);
  assert.deepEqual(out.map((r) => r.email), ["lead@school.ac.th", "second@school.ac.th"]);
  assert.equal(out[0].name, "Lead Person");
  assert.equal(out[1].teamCode, "internal01");
  const dup = dedupeRecipients([...out, ...out]);
  assert.equal(dup.length, 2);
});

test("recipients: suppression differs for bulk and conversations", () => {
  const list = ["a@x.com", "b@x.com", "c@x.com"].map((email) => ({ email, name: null, teamId: null, teamCode: null, teamName: null }));
  const sup = new Map([["a@x.com", "unsubscribe"], ["b@x.com", "bounce"]]);
  assert.deepEqual(filterSuppressed(list, sup, true).recipients.map((r) => r.email), ["c@x.com"]);
  const conv = filterSuppressed(list, sup, false);
  assert.deepEqual(conv.recipients.map((r) => r.email), ["a@x.com", "c@x.com"]);
  assert.equal(conv.suppressedCount, 1);
});

test("idempotency keys are stable per recipient and differ between recipients", () => {
  const a = deriveIdempotencyKey("k", "A@x.com");
  assert.equal(a, deriveIdempotencyKey("k", "a@x.com"));
  assert.notEqual(a, deriveIdempotencyKey("k", "b@x.com"));
  assert.notEqual(a, deriveIdempotencyKey("k2", "a@x.com"));
  assert.ok(a.length <= 100);
});

test("backoff schedule is 1m, 5m, 15m, 1h", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(backoffMs), [60_000, 300_000, 900_000, 3_600_000, 3_600_000]);
});

test("reply tokens are url-safe and long enough", () => {
  const t = newReplyToken();
  assert.match(t, /^[A-Za-z0-9_-]{24,}$/);
  assert.notEqual(t, newReplyToken());
});

test("unsubscribe tokens verify and reject tampering", () => {
  const secret = "unit-test-secret-0123456789";
  const token = signUnsubscribeToken("Person@Example.com", secret)!;
  assert.equal(verifyUnsubscribeToken(token, secret), "person@example.com");
  const [payload, mac] = token.split(".");
  const other = Buffer.from("other@example.com").toString("base64url");
  assert.equal(verifyUnsubscribeToken(`${other}.${mac}`, secret), null);
  assert.equal(verifyUnsubscribeToken(`${payload}.${mac}x`, secret), null);
  assert.equal(verifyUnsubscribeToken(token, "different-secret-0123456789"), null);
  assert.equal(verifyUnsubscribeToken("garbage", secret), null);
  assert.equal(signUnsubscribeToken("a@b.c", ""), null);
});
