import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkIdTokenClaims,
  decodeFlowState,
  encodeFlowState,
  googleConfigured,
  googleErrorMessage,
  safeNext,
  stateMatches,
} from "../src/lib/applicant/google-rules";

test("safeNext allows only relative applicant paths", () => {
  assert.equal(safeNext("/applications?track=internal"), "/applications?track=internal");
  assert.equal(safeNext("/applications/abc"), "/applications/abc");
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil", "javascript:alert(1)", "/dashboard", "/applicationsx", "", undefined, null, "/applications\n/x", "/" + "a".repeat(400)]) {
    assert.equal(safeNext(bad), "/applications", String(bad));
  }
});

test("flow state round-trips and rejects junk", () => {
  const flow = { state: "s".repeat(32), nonce: "n".repeat(32), verifier: "v".repeat(64), next: "/applications" };
  assert.deepEqual(decodeFlowState(encodeFlowState(flow)), flow);
  assert.equal(decodeFlowState(undefined), null);
  assert.equal(decodeFlowState("not-base64-json"), null);
  assert.equal(decodeFlowState(encodeFlowState({ ...flow, state: "x" })), null);
  assert.equal(decodeFlowState(encodeFlowState({ ...flow, next: "https://evil.example" }))?.next, "/applications");
});

test("stateMatches compares exactly", () => {
  assert.ok(stateMatches("abc123", "abc123"));
  assert.ok(!stateMatches("abc123", "abc124"));
  assert.ok(!stateMatches("abc123", "abc12"));
  assert.ok(!stateMatches("abc123", null));
  assert.ok(!stateMatches("abc123", ""));
});

test("ID token claims are verified", () => {
  const now = 1_700_000_000_000;
  const good = { iss: "https://accounts.google.com", aud: "cid", exp: now / 1000 + 600, nonce: "n", email: "A@B.com", email_verified: true, name: "Ann" };
  const opts = { clientId: "cid", nonce: "n", now };
  assert.deepEqual(checkIdTokenClaims(good, opts), { email: "a@b.com", name: "Ann" });
  assert.ok(checkIdTokenClaims({ ...good, iss: "accounts.google.com" }, opts));
  assert.equal(checkIdTokenClaims({ ...good, iss: "https://evil" }, opts), null);
  assert.equal(checkIdTokenClaims({ ...good, aud: "other" }, opts), null);
  assert.equal(checkIdTokenClaims({ ...good, exp: now / 1000 - 1 }, opts), null);
  assert.equal(checkIdTokenClaims({ ...good, nonce: "x" }, opts), null);
  assert.equal(checkIdTokenClaims({ ...good, email_verified: false }, opts), null);
  assert.equal(checkIdTokenClaims({ ...good, email: undefined }, opts), null);
});

test("google is configured only with both env vars", () => {
  assert.equal(googleConfigured({}), false);
  assert.equal(googleConfigured({ GOOGLE_CLIENT_ID: "a" }), false);
  assert.equal(googleConfigured({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" }), true);
});

test("error codes map to friendly messages only when known", () => {
  assert.ok(googleErrorMessage("denied"));
  assert.equal(googleErrorMessage("constructor"), null);
  assert.equal(googleErrorMessage(undefined), null);
});
