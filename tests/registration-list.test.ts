import assert from "node:assert/strict";
import { test } from "node:test";
import { filterAndSort, type RegisterRow } from "../src/lib/competition/registration-list";

const base: RegisterRow = {
  id: "two", code: "external2", name: "Zen Clinic", members: 2,
  representative: "Som", email: "som@example.com", memberNames: ["Som", "Kanda"],
  registered: 100, status: "Accepted", payment: "Verified", round: "Submitted",
  archived: false, folder: "https://drive.google.com/drive/folders/sample123456",
  access: "Checked", finalist: true, consent: 2, finalConsent: 1,
};
const next = { ...base, id: "ten", code: "external10", name: "Apple", members: 4, representative: "Aya",
  email: "aya@example.com", memberNames: ["Aya", "Yen"], registered: 200, status: "Registered",
  payment: "Pending", round: "Not submitted", folder: null, access: "—", finalist: false, consent: 4 };
const rows = [next, base];

test("team IDs sort numerically and other sorts do not mutate server data", () => {
  assert.deepEqual(filterAndSort(rows, "", "all", "code", true), [base, next]);
  assert.deepEqual(filterAndSort(rows, "", "all", "email", true), [next, base]);
  assert.deepEqual(filterAndSort(rows, "", "all", "name", false), [base, next]);
  assert.deepEqual(filterAndSort(rows, "", "all", "registered", false), [next, base]);
  assert.deepEqual(rows, [next, base]);
});

test("search includes members, status filters and outstanding finalist consent", () => {
  assert.deepEqual(filterAndSort(rows, "  KANda", "Accepted", "code", true), [base]);
  assert.deepEqual(filterAndSort(rows, "som@", "Registered", "code", true), []);
  assert.deepEqual(filterAndSort(rows, "", "consent", "code", true), [base]);
  assert.deepEqual(filterAndSort(rows, "", "unverified", "code", true), [next]);
  assert.deepEqual(filterAndSort(rows, "", "missing", "code", true), [next]);
  assert.deepEqual(filterAndSort(rows, "", "access", "code", true), []);
});
