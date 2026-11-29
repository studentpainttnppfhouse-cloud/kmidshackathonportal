/**
 * The homepage QR route is public and must return a scannable SVG. APP_URL is
 * set so `appOrigin` does not need a request context.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { GET } from "../src/app/qr/route";

test("GET /qr returns an SVG", async () => {
  process.env.APP_URL = "https://example.test";
  const res = await GET(new Request("http://localhost/qr"));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /^image\/svg\+xml/);
  assert.equal(res.headers.get("content-disposition"), null);
  assert.ok((await res.text()).includes("<svg"));
});

test("GET /qr?download=1 sets the filename", async () => {
  process.env.APP_URL = "https://example.test";
  const res = await GET(new Request("http://localhost/qr?download=1"));
  assert.match(res.headers.get("content-disposition") ?? "", /kmids-hackathon-2027-homepage-qr\.svg/);
});
