import PostalMime from "postal-mime";

interface Env {
  GMAIL_FORWARD_TO: string;
  PORTAL_INBOUND_URL: string;
  INBOUND_EMAIL_SECRET: string;
}

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const RETRY_DELAYS_MS = [1000, 3000];

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", data));
}

/** hex(hmac-sha256(secret, text)); identical to node:crypto createHmac in the portal. */
async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function handle(message: ForwardableEmailMessage, env: Env): Promise<void> {
  // Gmail keeps a copy first, even if everything after this fails.
  try {
    await message.forward(env.GMAIL_FORWARD_TO);
  } catch (err) {
    console.error("forward to Gmail failed", String(err));
  }

  const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
  const email = await PostalMime.parse(raw);

  const messageId = email.messageId?.trim() || null;
  const id = messageId ?? `sha256:${await sha256Hex(raw)}`;

  let total = 0;
  const attachments: { filename: string; mimeType: string; contentBase64: string; size: number }[] = [];
  const droppedAttachments: string[] = [];
  for (const a of email.attachments ?? []) {
    const bytes =
      typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content as ArrayBuffer);
    const name = a.filename ?? "attachment";
    if (total + bytes.byteLength > MAX_ATTACHMENT_BYTES) {
      droppedAttachments.push(name);
      continue;
    }
    total += bytes.byteLength;
    attachments.push({
      filename: name,
      mimeType: a.mimeType || "application/octet-stream",
      contentBase64: toBase64(bytes),
      size: bytes.byteLength,
    });
  }

  const addr = (m?: { address?: string; name?: string }) => ({ address: m?.address ?? "", name: m?.name ?? "" });
  const payload = {
    id,
    envelopeFrom: message.from,
    envelopeTo: message.to,
    messageId,
    inReplyTo: email.inReplyTo ?? null,
    references: email.references ?? null,
    from: addr(email.from),
    to: (email.to ?? []).map(addr),
    cc: (email.cc ?? []).map(addr),
    replyTo: email.replyTo?.[0]?.address ?? null,
    subject: email.subject ?? "",
    date: email.date ?? null,
    text: email.text ?? null,
    html: email.html ?? null,
    attachments,
    droppedAttachments,
    autoSubmitted: message.headers.get("auto-submitted"),
  };
  const body = JSON.stringify(payload);

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      const t = Math.floor(Date.now() / 1000);
      const v1 = await hmacHex(env.INBOUND_EMAIL_SECRET, `${t}.${body}`);
      const res = await fetch(env.PORTAL_INBOUND_URL, {
        method: "POST",
        headers: { "content-type": "application/json", "x-kmids-signature": `t=${t},v1=${v1}` },
        body,
      });
      if (res.status < 500) {
        if (!res.ok) console.error("portal rejected inbound mail", res.status);
        return;
      }
      console.error("portal error", res.status);
    } catch (err) {
      console.error("portal post failed", String(err));
    }
    if (attempt < RETRY_DELAYS_MS.length) await sleep(RETRY_DELAYS_MS[attempt]);
  }
}

export default {
  async email(message: ForwardableEmailMessage, env: Env, _ctx: ExecutionContext): Promise<void> {
    try {
      await handle(message, env);
    } catch (err) {
      // Never bounce the mail: Gmail already has it.
      console.error("inbound handler failed", String(err));
    }
  },
} satisfies ExportedHandler<Env>;
