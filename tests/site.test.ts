/**
 * The public website's content model, away from the database and the browser.
 *
 * The editor and the public page share one schema, so these checks are what
 * keep a half-typed draft from reaching a visitor.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_CONTENT,
  REGISTER_EXTERNAL,
  REGISTER_INTERNAL,
  contentSchema,
  imageSlotSchema,
  imageSlots,
  missingAlt,
  parseContent,
  sectionSchema,
  validateContent,
  visibleSections,
  type SiteContent,
} from "../src/lib/site/content";
import { isParentType } from "../src/lib/attachments";
import { sniffImage } from "../src/lib/site/images";

const clone = (): SiteContent => structuredClone(DEFAULT_CONTENT);

test("the first draft is valid", () => {
  assert.equal(contentSchema.safeParse(DEFAULT_CONTENT).success, true);
  assert.deepEqual(parseContent(DEFAULT_CONTENT), DEFAULT_CONTENT);
});

test("bad input falls back to the first draft", () => {
  assert.deepEqual(parseContent(null), DEFAULT_CONTENT);
  assert.deepEqual(parseContent("nope"), DEFAULT_CONTENT);
  assert.deepEqual(parseContent({ meta: {}, sections: [] }), DEFAULT_CONTENT);
  const broken = clone();
  (broken.sections[0] as { type: string }).type = "banner";
  assert.deepEqual(parseContent(broken), DEFAULT_CONTENT);
});

test("every section type is in the first draft once, with a stable id", () => {
  const types = DEFAULT_CONTENT.sections.map((s) => s.type);
  assert.equal(new Set(types).size, types.length);
  assert.equal(new Set(DEFAULT_CONTENT.sections.map((s) => s.id)).size, types.length);
  for (const type of ["hero", "stats", "about", "themes", "tracks", "timeline", "prizes", "how", "judging", "faq", "partners", "contact"]) {
    assert.ok(types.includes(type as never), `missing ${type}`);
  }
});

test("sections are a union by type", () => {
  const hero = DEFAULT_CONTENT.sections.find((s) => s.type === "hero");
  assert.ok(hero);
  assert.equal(sectionSchema.safeParse(hero).success, true);
  // A faq item in a hero is not a hero.
  assert.equal(sectionSchema.safeParse({ ...hero, type: "faq" }).success, false);
  assert.equal(sectionSchema.safeParse({ id: "x", type: "unknown" }).success, false);
});

test("the same section cannot appear twice", () => {
  const doubled = clone();
  doubled.sections.push(structuredClone(doubled.sections[1]));
  assert.equal(contentSchema.safeParse(doubled).success, false);
  assert.equal(validateContent(doubled).ok, false);
});

test("lists and strings are bounded", () => {
  const long = clone();
  const stats = long.sections.find((s) => s.type === "stats");
  assert.ok(stats && stats.type === "stats");
  stats.items = Array.from({ length: 50 }, () => ({ value: "1", label: "x" }));
  assert.equal(contentSchema.safeParse(long).success, false);

  const wide = clone();
  wide.meta.title = "x".repeat(500);
  assert.equal(contentSchema.safeParse(wide).success, false);
});

test("an image slot needs alt text and a sane id", () => {
  assert.equal(imageSlotSchema.safeParse({ alt: "" }).success, true);
  assert.equal(imageSlotSchema.safeParse({ imageId: "cm1abcdefghij", alt: "Students" }).success, true);
  assert.equal(imageSlotSchema.safeParse({ imageId: "../etc/passwd", alt: "x" }).success, false);
  assert.equal(imageSlotSchema.safeParse({ imageId: "short", alt: "x" }).success, false);
  assert.equal(imageSlotSchema.safeParse({ imageId: "cm1abcdefghij" }).success, false);
  assert.equal(imageSlotSchema.safeParse({ alt: "a".repeat(300) }).success, false);
});

test("publishing is blocked for a picture without alt text", () => {
  const content = clone();
  assert.deepEqual(missingAlt(content), []);
  const hero = content.sections[0];
  assert.ok(hero.type === "hero");
  hero.image = { imageId: "cm1abcdefghij", alt: "  " };
  assert.deepEqual(missingAlt(content), ["Hero"]);
  hero.image = { imageId: "cm1abcdefghij", alt: "Students at a table" };
  assert.deepEqual(missingAlt(content), []);
  assert.ok(imageSlots(content).length > 8);
});

test("links must be http or https", () => {
  const bad = clone();
  bad.meta.rulesUrl = "javascript:alert(1)";
  assert.equal(contentSchema.safeParse(bad).success, false);
  bad.meta.rulesUrl = "https://example.com/rules";
  assert.equal(contentSchema.safeParse(bad).success, true);
});

test("hidden sections are left out of the page", () => {
  const content = clone();
  content.sections[2] = { ...content.sections[2], hidden: true };
  assert.equal(visibleSections(content).length, content.sections.length - 1);
});

test("no first-draft copy contains an em dash", () => {
  const text = JSON.stringify(DEFAULT_CONTENT);
  assert.equal(text.includes("—"), false);
  assert.equal(text.includes("–"), false);
});

test("the register buttons go to the permanent links", () => {
  assert.equal(REGISTER_INTERNAL, "/register/internal");
  assert.equal(REGISTER_EXTERNAL, "/register/external");
  const hero = DEFAULT_CONTENT.sections.find((s) => s.type === "hero");
  assert.ok(hero && hero.type === "hero");
  assert.match(hero.internalCta, /KMIDS students/);
  assert.match(hero.externalCta, /other schools/);
});

test("the first draft states the agreed facts", () => {
  const text = JSON.stringify(DEFAULT_CONTENT);
  for (const fact of ["599 THB", "150", "top 23", "7,000 THB", "14 February 2027", "21 to 22 March 2027", "support@kmidshackportal.com", "help@kmidshackportal.com"]) {
    assert.ok(text.toLowerCase().includes(fact.toLowerCase()), `missing: ${fact}`);
  }
});

test("site pictures are a known attachment parent", () => {
  assert.equal(isParentType("site_image"), true);
});

test("only raster images are accepted, judged by their bytes", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const gif = Uint8Array.from(Buffer.from("GIF89a"));
  const webp = Uint8Array.from(Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "));
  const avif = Uint8Array.from(Buffer.from("\u0000\u0000\u0000\u001cftypavif"));
  assert.equal(sniffImage(png)?.mime, "image/png");
  assert.equal(sniffImage(jpg)?.mime, "image/jpeg");
  assert.equal(sniffImage(gif)?.mime, "image/gif");
  assert.equal(sniffImage(webp)?.mime, "image/webp");
  assert.equal(sniffImage(avif)?.mime, "image/avif");
  assert.equal(sniffImage(Uint8Array.from(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))), null);
  assert.equal(sniffImage(Uint8Array.from(Buffer.from("<script>alert(1)</script>"))), null);
});

test("heads edit the website, admins publish it, the grid can switch it off", async () => {
  const { canWebsite } = await import("../src/lib/policy");
  const who = (tier: string, extra: Record<string, unknown> = {}) =>
    ({ tier, isActive: true, deletedAt: null, isAlumni: false, ...extra }) as never;
  assert.equal(canWebsite(who("T1_MEMBER"), "view"), false);
  assert.equal(canWebsite(who("T2_HEAD"), "edit"), true);
  assert.equal(canWebsite(who("T2_HEAD"), "publish"), false);
  assert.equal(canWebsite(who("T3_ADMIN"), "publish"), true);
  assert.equal(canWebsite(who("T3_ADMIN", { isAlumni: true }), "view"), false);
  assert.equal(canWebsite(who("T3_ADMIN", { isActive: false }), "view"), false);
  assert.equal(canWebsite(who("T3_ADMIN", { pageGrants: { website: "NONE" } }), "view"), false);
  assert.equal(canWebsite(who("T3_ADMIN", { pageGrants: { website: "READ" } }), "view"), true);
  assert.equal(canWebsite(who("T3_ADMIN", { pageGrants: { website: "READ" } }), "edit"), false);
  assert.equal(canWebsite(null, "view"), false);
});
