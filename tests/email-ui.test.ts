/**
 * The pure parts of the Email workspace: turning stranger-written HTML into
 * safe text, unread state, and the URL and query helpers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeEntities, htmlToText, messageText, snippetOf, splitQuoted } from "../src/lib/email/sanitize";
import {
  hasChanges,
  inboxHref,
  isUnread,
  messageWhere,
  parseInboxParams,
  parseRecipientText,
  parseSince,
  previewTokens,
  relativeTime,
  repliedByOther,
  threadWhere,
} from "../src/lib/email/view";

test("htmlToText removes scripts, styles and every tag", () => {
  const out = htmlToText(
    `<html><head><style>p{color:red}</style><script>alert(1)</script></head><body><p onclick="x()">Hello <b>team</b></p><script>steal()</script><img src=x onerror=alert(1)></body></html>`,
  );
  assert.equal(out, "Hello team");
  assert.doesNotMatch(out, /<|alert|steal|color:red/);
});

test("htmlToText drops an unclosed script to the end", () => {
  assert.equal(htmlToText("Before<script>evil("), "Before");
});

test("htmlToText decodes entities", () => {
  assert.equal(htmlToText("<p>Fish &amp; chips &lt;3 &#233;&#x41;&nbsp;ok &quot;q&quot;</p>"), 'Fish & chips <3 éA ok "q"');
  assert.equal(decodeEntities("&unknown; &#0; &#x110000;"), "&unknown;  ");
});

test("htmlToText keeps links as text and drops unsafe ones", () => {
  const out = htmlToText(`See <a href="https://example.com/rules">the rules</a> or <a href="javascript:alert(1)">click</a> or <a href="https://a.test">https://a.test</a>`);
  assert.equal(out, "See the rules (https://example.com/rules) or click or https://a.test");
  assert.doesNotMatch(out, /javascript:/);
});

test("htmlToText keeps line breaks and lists", () => {
  const out = htmlToText("<p>One</p><p>Two<br>three</p><ul><li>a</li><li>b</li></ul>");
  assert.equal(out, "One\n\nTwo\nthree\n\n- a\n- b");
});

test("messageText prefers the text part and falls back to HTML", () => {
  assert.equal(messageText({ bodyText: " Hi ", bodyHtml: "<b>Other</b>" }), "Hi");
  assert.equal(messageText({ bodyText: "", bodyHtml: "<b>Other</b>" }), "Other");
  assert.equal(messageText({}), "");
});

test("splitQuoted separates the reply from quoted history", () => {
  const a = splitQuoted("Thanks, done.\n\nOn Mon, 3 Nov 2026 at 10:00, Support <support@x.com> wrote:\n> Please pay.\n> Soon.");
  assert.equal(a.body, "Thanks, done.");
  assert.match(a.quoted, /^On Mon/);
  const b = splitQuoted("Yes.\n\n-----Original Message-----\nFrom: a\nSent: b");
  assert.equal(b.body, "Yes.");
  const c = splitQuoted("Just text, no history.");
  assert.deepEqual(c, { body: "Just text, no history.", quoted: "" });
  const d = splitQuoted("> only quoted\n> lines");
  assert.equal(d.quoted, "");
});

test("snippetOf is one short line without quoted text", () => {
  const s = snippetOf("Line one\nline two\n\nOn Tue, X wrote:\n> old", 20);
  assert.ok(s.length <= 20);
  assert.doesNotMatch(s, /old|wrote/);
});

test("isUnread: only outside mail we have not opened", () => {
  const at = new Date("2026-11-28T10:00:00Z");
  const t = { lastMessageAt: at, lastDirection: "in" };
  assert.equal(isUnread(t, null), true);
  assert.equal(isUnread(t, new Date("2026-11-28T09:59:59Z")), true);
  assert.equal(isUnread(t, at), false);
  assert.equal(isUnread(t, new Date("2026-11-28T11:00:00Z")), false);
  assert.equal(isUnread({ ...t, lastDirection: "out" }, null), false);
});

test("parseInboxParams falls back to safe defaults", () => {
  assert.deepEqual(parseInboxParams({}), { tab: "inbox", mailbox: "all", status: "open", assign: "all", q: "", page: 1 });
  const p = parseInboxParams({ tab: "failed", mailbox: ["help"], status: "bogus", assign: "me", q: "  hi  ", page: "3" });
  assert.equal(p.tab, "failed");
  assert.equal(p.mailbox, "help");
  assert.equal(p.status, "open");
  assert.equal(p.assign, "me");
  assert.equal(p.q, "hi");
  assert.equal(p.page, 3);
  assert.equal(parseInboxParams({ page: "-4" }).page, 1);
  assert.equal(parseInboxParams({ q: "x".repeat(500) }).q.length, 100);
});

test("inboxHref leaves defaults out and resets the page", () => {
  const base = parseInboxParams({});
  assert.equal(inboxHref(base, {}), "/email");
  assert.equal(inboxHref(base, { mailbox: "help", status: "all" }), "/email?mailbox=help&status=all");
  assert.equal(inboxHref({ ...base, page: 4 }, { q: "pay" }), "/email?q=pay");
  assert.equal(inboxHref(base, { page: 2 }), "/email?page=2");
});

test("threadWhere builds the filters", () => {
  const p = parseInboxParams({ mailbox: "support", status: "resolved", assign: "none", q: "visa" });
  const where = threadWhere(p, "u1");
  const and = (where.AND ?? []) as object[];
  assert.deepEqual(and[0], { kind: "conversation" });
  assert.ok(and.some((c) => JSON.stringify(c) === JSON.stringify({ mailbox: "support" })));
  assert.ok(and.some((c) => JSON.stringify(c) === JSON.stringify({ status: "resolved" })));
  assert.ok(and.some((c) => JSON.stringify(c) === JSON.stringify({ assigneeId: null })));
  assert.ok(and.some((c) => "OR" in c));
  const mine = (threadWhere(parseInboxParams({ assign: "me", status: "all" }), "u1").AND ?? []) as object[];
  assert.ok(mine.some((c) => JSON.stringify(c) === JSON.stringify({ assigneeId: "u1" })));
  assert.equal(mine.some((c) => "status" in c), false);
});

test("messageWhere scopes drafts to the person and failures to failed states", () => {
  const drafts = JSON.stringify(messageWhere(parseInboxParams({ tab: "drafts" }), "u1"));
  assert.match(drafts, /"status":"draft"/);
  assert.match(drafts, /"sentById":"u1"/);
  const failed = JSON.stringify(messageWhere(parseInboxParams({ tab: "failed" }), "u1"));
  assert.match(failed, /bounced/);
  assert.match(failed, /complained/);
  const sent = JSON.stringify(messageWhere(parseInboxParams({ tab: "sent" }), "u1"));
  assert.match(sent, /"not":"draft"/);
});

test("repliedByOther only fires for someone else, after the page opened", () => {
  const t0 = "2026-11-28T10:00:00.000Z";
  const t1 = "2026-11-28T10:05:00.000Z";
  assert.equal(repliedByOther(t0, { at: t1, byId: "riya" }, "me"), true);
  assert.equal(repliedByOther(t0, { at: t1, byId: "me" }, "me"), false);
  assert.equal(repliedByOther(t1, { at: t1, byId: "riya" }, "me"), false);
  assert.equal(repliedByOther(null, { at: t1, byId: "riya" }, "me"), true);
  assert.equal(repliedByOther(t0, { at: null, byId: null }, "me"), false);
});

test("relativeTime reads in plain English", () => {
  const now = new Date("2026-11-28T12:00:00Z");
  assert.equal(relativeTime(new Date("2026-11-28T11:59:40Z"), now), "just now");
  assert.equal(relativeTime(new Date("2026-11-28T11:58:00Z"), now), "2 minutes ago");
  assert.equal(relativeTime(new Date("2026-11-28T11:59:00Z"), now), "1 minute ago");
  assert.equal(relativeTime(new Date("2026-11-28T09:00:00Z"), now), "3 hours ago");
  assert.equal(relativeTime(new Date("2026-11-25T12:00:00Z"), now), "3 days ago");
});

test("previewTokens fills the three tokens", () => {
  assert.equal(previewTokens("Hi {{name}} of {{team}} ({{teamCode}})", { name: "Mali", team: "Owls", teamCode: "internal01" }), "Hi Mali of Owls (internal01)");
  assert.equal(previewTokens("Hi {{ Name }}", {}), "Hi there");
});

test("parseRecipientText validates, lower-cases and removes duplicates", () => {
  const r = parseRecipientText("A@x.com, b@y.org;  a@x.com\nnot-an-email <c@z.io>");
  assert.deepEqual(r.valid, ["a@x.com", "b@y.org", "c@z.io"]);
  assert.deepEqual(r.invalid, ["not-an-email"]);
});

test("change sets and the since value", () => {
  assert.equal(hasChanges({ threads: [], messages: [] }), false);
  assert.equal(hasChanges({ threads: [], messages: [{ id: "m", threadId: null, status: "sent", updatedAt: "" }] }), true);
  const now = new Date("2026-11-28T12:00:00Z");
  assert.equal(parseSince("2026-11-28T11:59:00Z", now).toISOString(), "2026-11-28T11:59:00.000Z");
  assert.equal(parseSince(null, now).toISOString(), "2026-11-28T11:59:45.000Z");
  assert.equal(parseSince("garbage", now).toISOString(), "2026-11-28T11:59:45.000Z");
  assert.equal(parseSince("2026-11-28T13:00:00Z", now).toISOString(), now.toISOString());
  assert.equal(parseSince("2020-01-01T00:00:00Z", now).toISOString(), "2026-11-27T12:00:00.000Z");
});
