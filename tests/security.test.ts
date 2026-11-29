/**
 * Rules added in the security pass. Each one closes a specific attack, named
 * next to the test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { activeFailedLogins, hashCode, passwordSchema, shouldLock } from "../src/lib/auth";
import { isTrustedHost, trustedHosts } from "../src/lib/request";

test("reset codes are stored as a SHA-256 hex hash", () => {
  const hash = hashCode("abc");
  assert.equal(hash.length, 64);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, hashCode("abc"));
  assert.notEqual(hash, hashCode("abd"));
});

test("an expired lockout no longer counts old failures (owner cannot be locked out forever)", () => {
  const past = new Date(Date.now() - 60_000);
  const future = new Date(Date.now() + 60_000);
  assert.equal(activeFailedLogins({ failedLogins: 5, lockedUntil: past }), 0);
  assert.equal(shouldLock(activeFailedLogins({ failedLogins: 5, lockedUntil: past })), false);
  assert.equal(activeFailedLogins({ failedLogins: 5, lockedUntil: future }), 5);
  assert.equal(activeFailedLogins({ failedLogins: 3, lockedUntil: null }), 3);
});

test("passwords longer than bcrypt's 72 bytes are refused", () => {
  assert.equal(passwordSchema.safeParse("a".repeat(72)).success, true);
  assert.equal(passwordSchema.safeParse("a".repeat(73)).success, false);
  // 24 Thai letters = 72 bytes, 25 = 75 bytes.
  assert.equal(passwordSchema.safeParse("ก".repeat(24)).success, true);
  assert.equal(passwordSchema.safeParse("ก".repeat(25)).success, false);
});

test("in production only trusted hosts are believed (reset links cannot point elsewhere)", () => {
  const env = process.env as Record<string, string | undefined>;
  const saved = { NODE_ENV: env.NODE_ENV, APP_URL: env.APP_URL, R: env.RENDER_EXTERNAL_HOSTNAME, T: env.TRUSTED_HOSTS };
  try {
    env.NODE_ENV = "production";
    env.APP_URL = "https://portal.example.org";
    env.RENDER_EXTERNAL_HOSTNAME = "hackathon-studio.onrender.com";
    env.TRUSTED_HOSTS = "extra.example.org";
    assert.ok(trustedHosts().includes("portal.example.org"));
    assert.equal(isTrustedHost("portal.example.org"), true);
    assert.equal(isTrustedHost("hackathon-studio.onrender.com"), true);
    assert.equal(isTrustedHost("kmidshackportal.com"), true);
    assert.equal(isTrustedHost("extra.example.org"), true);
    assert.equal(isTrustedHost("evil.example"), false);
    assert.equal(isTrustedHost("portal.example.org.evil.example"), false);
    assert.equal(isTrustedHost("localhost.evil.example"), false);
    assert.equal(isTrustedHost("127.0.0.1.evil.example"), false);
    assert.equal(isTrustedHost("localhost:3200"), true);
    env.NODE_ENV = "development";
    assert.equal(isTrustedHost("anything:3200"), true);
  } finally {
    env.NODE_ENV = saved.NODE_ENV;
    env.APP_URL = saved.APP_URL;
    env.RENDER_EXTERNAL_HOSTNAME = saved.R;
    env.TRUSTED_HOSTS = saved.T;
  }
});
