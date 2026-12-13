import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { staffBlockKey } from "../src/lib/staff-block-policy";

test("staff block survives case and whitespace changes without retaining profile data", () => {
  const key = staffBlockKey("former.staff@kmids.ac.th");
  assert.equal(staffBlockKey("  Former.Staff@KMIDS.AC.TH  "), key);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.notEqual(staffBlockKey("another.staff@kmids.ac.th"), key);
  assert.notEqual(createHash("sha256").update("former.staff@kmids.ac.th").digest("hex"), key);
});
