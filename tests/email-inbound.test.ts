import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { signInbound, verifyInbound } from "../src/lib/email/inbound-signature";
import {
  extractReplyToken,
  inboundKey,
  mailboxFor,
  messageIdsFromHeaders,
  normaliseSubject,
} from "../src/lib/email/threading";

const SECRET = "a-long-enough-inbound-secret";
const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWx";

test("signature: valid, tampered and stale", () => {
  const body = JSON.stringify({ a: 1 });
  const now = 1_800_000_000;
  const header = signInbound(SECRET, body, now);
  assert.equal(verifyInbound(SECRET, header, body, now + 10), true);
  assert.equal(verifyInbound(SECRET, header, body + " ", now), false);
  assert.equal(verifyInbound("other-secret-other-secret", header, body, now), false);
  assert.equal(verifyInbound(SECRET, header, body, now + 301), false);
  assert.equal(verifyInbound(SECRET, header, body, now - 301), false);
  assert.equal(verifyInbound(SECRET, null, body, now), false);
  assert.equal(verifyInbound(SECRET, "garbage", body, now), false);
});

test("signature matches the Web Crypto code the Worker uses", async () => {
  const body = '{"hello":"wörld"}';
  const t = 1_800_000_123;
  const key = await webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await webcrypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  assert.equal(signInbound(SECRET, body, t), `t=${t},v1=${hex}`);
  assert.equal(verifyInbound(SECRET, `t=${t},v1=${hex}`, body, t), true);
});

test("reply token in To or Cc, any case", () => {
  assert.equal(extractReplyToken([`support+${TOKEN}@kmidshackportal.com`]), TOKEN);
  assert.equal(extractReplyToken(["a@b.com", `Help+${TOKEN}@KMIDSHACKPORTAL.COM`]), TOKEN);
  assert.equal(extractReplyToken([`Support <support+${TOKEN}@kmidshackportal.com>`]), TOKEN);
  assert.equal(extractReplyToken(["support@kmidshackportal.com"]), null);
  assert.equal(extractReplyToken(["support+short@kmidshackportal.com"]), null);
  assert.equal(extractReplyToken([`support+${TOKEN}@evil.com`]), null);
});

test("mailbox detection", () => {
  assert.equal(mailboxFor(["help@kmidshackportal.com"]), "help");
  assert.equal(mailboxFor([`HELP+${TOKEN}@kmidshackportal.com`]), "help");
  assert.equal(mailboxFor(["support@kmidshackportal.com"]), "support");
  assert.equal(mailboxFor(["x@y.com", "support@kmidshackportal.com", "help@kmidshackportal.com"]), "help");
  assert.equal(mailboxFor([]), "support");
});

test("message ids from headers", () => {
  assert.deepEqual(messageIdsFromHeaders("<a@x>", "<b@x> <a@x>\n <c@x>"), ["<a@x>", "<b@x>", "<c@x>"]);
  assert.deepEqual(messageIdsFromHeaders(null, undefined), []);
  assert.deepEqual(messageIdsFromHeaders("no brackets", ""), []);
});

test("subject normalising", () => {
  assert.equal(normaliseSubject("Re: RE: Fwd: Fw: Hello"), "Hello");
  assert.equal(normaliseSubject("[External] Re: Team  question"), "Team question");
  assert.equal(normaliseSubject("Re:"), "(no subject)");
  assert.equal(normaliseSubject("Regarding fees"), "Regarding fees");
});

test("dedupe key is stable", () => {
  const a = { messageId: "<x@y>", from: { address: "A@b.com" } };
  assert.equal(inboundKey(a), inboundKey({ ...a, subject: "different" }));
  assert.notEqual(inboundKey(a), inboundKey({ messageId: "<z@y>" }));
  const n = { from: { address: "A@b.com" }, date: "d", subject: "s", text: "t" };
  assert.equal(inboundKey(n), inboundKey({ ...n, from: { address: "a@B.com" } }));
  assert.notEqual(inboundKey(n), inboundKey({ ...n, text: "u" }));
});
