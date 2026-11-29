import { test } from "node:test";
import assert from "node:assert/strict";
import { deliverReset, type ResetDeps } from "../src/lib/recovery";

/** In-memory stand-in for the PasswordReset table and the audit log. */
function fake(sendResults: boolean[]) {
  const codes = new Map<string, { used: boolean }>();
  const audits: string[] = [];
  let n = 0;
  const deps: ResetDeps = {
    createCode: async () => {
      const id = `c${++n}`;
      codes.set(id, { used: false });
      return { id };
    },
    voidOtherCodes: async (keep) => {
      for (const [id, c] of codes) if (id !== keep) c.used = true;
    },
    deleteCode: async (id) => {
      codes.delete(id);
    },
    send: async () => sendResults.shift() ?? false,
    audit: async (action) => {
      audits.push(action);
    },
  };
  return { deps, codes, audits };
}

test("recovery: a failed send discards the new code, keeps the old link, and is audited without secrets", async () => {
  const { deps, codes, audits } = fake([true, false, true]);
  assert.equal(await deliverReset("u1", deps), true);
  const errors: unknown[][] = [];
  const orig = console.error;
  console.error = (...a: unknown[]) => void errors.push(a);
  try {
    assert.equal(await deliverReset("u1", deps), false);
  } finally {
    console.error = orig;
  }
  // The earlier working link is untouched; the failed one is gone.
  assert.deepEqual([...codes.entries()].map(([id, c]) => [id, c.used]), [["c1", false]]);
  assert.ok(audits.includes("recovery_email_failed"));
  assert.equal(errors.length, 1);
  // A later request still gets a fresh, working code and retires the older one.
  assert.equal(await deliverReset("u1", deps), true);
  assert.deepEqual([...codes.entries()].map(([id, c]) => [id, c.used]), [["c1", true], ["c3", false]]);
});

test("recovery: a thrown mailer is treated as a failed send, not a crash", async () => {
  const { deps, codes } = fake([]);
  deps.send = async () => {
    throw new Error("network down");
  };
  const orig = console.error;
  console.error = () => {};
  try {
    assert.equal(await deliverReset("u1", deps), false);
  } finally {
    console.error = orig;
  }
  assert.equal(codes.size, 0);
});

test("recovery: requestRecovery gives one fixed answer for known and unknown emails", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/lib/actions/people.ts", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export async function requestRecovery"));
  // The result of the background send is never read, so it cannot change the reply.
  assert.match(body, /after\(async \(\) => \{\s*await emailResetLink\(email\);\s*\}\);\s*return \{ ok: success \};/);
});
