#!/usr/bin/env node
// A tiny local stand-in for the Resend API, for end-to-end tests only.
//   MOCK_RESEND_PORT       port (default 4010)
//   MOCK_RESEND_FILE       JSON-lines file of recorded requests (default ./mock-resend-sent.jsonl)
//   MOCK_RESEND_FAIL_FIRST first N requests answer 500 (to test retries)
// Point the portal at it with RESEND_API_BASE=http://localhost:4010 and any RESEND_API_KEY.
import { createServer } from "node:http";
import { appendFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const port = Number(process.env.MOCK_RESEND_PORT || 4010);
const file = process.env.MOCK_RESEND_FILE || "mock-resend-sent.jsonl";
let failLeft = Number(process.env.MOCK_RESEND_FAIL_FIRST || 0);
const byKey = new Map();
const recorded = [];
writeFileSync(file, "");

const newId = () => randomBytes(8).toString("hex");

function record(entry) {
  recorded.push(entry);
  appendFileSync(file, JSON.stringify(entry) + "\n");
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

createServer((req, res) => {
  if (req.method === "GET" && req.url === "/__sent") return send(res, 200, recorded);
  if (req.method !== "POST" || (req.url !== "/emails" && req.url !== "/emails/batch")) return send(res, 404, { message: "not found" });

  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (failLeft > 0) {
      failLeft -= 1;
      return send(res, 500, { message: "mock failure" });
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return send(res, 422, { message: "invalid json" });
    }
    const key = req.headers["idempotency-key"];
    if (key && byKey.has(key)) return send(res, 200, byKey.get(key));

    let reply;
    if (req.url === "/emails/batch") {
      const items = Array.isArray(body) ? body : [];
      reply = { data: items.map((item) => { const id = newId(); record({ id, path: req.url, key, body: item }); return { id }; }) };
    } else {
      const id = newId();
      record({ id, path: req.url, key, body });
      reply = { id };
    }
    if (key) byKey.set(key, reply);
    send(res, 200, reply);
  });
}).listen(port, () => console.log(`mock resend on http://localhost:${port}, recording to ${file}`));
