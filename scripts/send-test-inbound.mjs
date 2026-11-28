#!/usr/bin/env node
// Post a signed sample inbound message to the portal, no Cloudflare needed.
// Usage: node scripts/send-test-inbound.mjs <url> <secret> <from> <to> <subject> [inReplyTo]
import { createHmac, randomUUID } from "node:crypto";

const [url, secret, from, to, subject, inReplyTo] = process.argv.slice(2);
if (!url || !secret || !from || !to || !subject) {
  console.error("Usage: node scripts/send-test-inbound.mjs <url> <secret> <from> <to> <subject> [inReplyTo]");
  process.exit(1);
}
const messageId = `<test.${randomUUID()}@example.test>`;
const payload = {
  id: messageId,
  envelopeFrom: from,
  envelopeTo: to,
  messageId,
  inReplyTo: inReplyTo ?? null,
  references: inReplyTo ?? null,
  from: { address: from, name: "Test Sender" },
  to: [{ address: to, name: "" }],
  cc: [],
  replyTo: null,
  subject,
  date: new Date().toISOString(),
  text: "This is a test message sent by scripts/send-test-inbound.mjs.",
  html: "<p>This is a test message sent by <b>scripts/send-test-inbound.mjs</b>.</p>",
  attachments: [],
  droppedAttachments: [],
};
const body = JSON.stringify(payload);
const t = Math.floor(Date.now() / 1000);
const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
const res = await fetch(url, {
  method: "POST",
  headers: { "content-type": "application/json", "x-kmids-signature": `t=${t},v1=${v1}` },
  body,
});
console.log(res.status, await res.text());
console.log("Message-ID:", messageId);
