# Email workspace

Staff read and answer `help@` and `support@` mail inside the portal, write to participants, and send bulk email. This file is the design and the contract between the parts.

## Addresses

| Address | Used for |
| --- | --- |
| `support@kmidshackportal.com` | Default sender and reply address for every staff conversation and bulk email |
| `help@kmidshackportal.com` | Inbound only. Conversations that start here are answered from `support@` |
| `no-reply@kmidshackportal.com` | Automated messages only (password reset, team links, consent). Each one says replies are not read and points to `support@` |

## Why inbound goes through a Cloudflare Email Worker

The root MX records belong to Cloudflare Email Routing, which already forwards `help@` and `support@` to `kmidshackportal@gmail.com`, and both routes pass delivery tests. A domain's root MX can point at one receiver only, so we do **not** add Resend inbound MX records. Instead:

1. In Cloudflare Email Routing, the `help@` and `support@` rules (and the `support+…@` sub-addresses) are changed from "Send to an email" to "Send to a Worker": `workers/email-inbound`.
2. The Worker first forwards the original message to Gmail (`message.forward`), so a Gmail copy always exists, even if the portal is down.
3. It then parses the MIME message (postal-mime) and POSTs it as JSON to `https://<portal>/api/email/inbound`, signed with HMAC-SHA256 (`INBOUND_EMAIL_SECRET`). It retries twice with backoff. A failed POST never bounces the mail.

Gmail API access is not needed.

## Outbound and delivery status

- Sent with Resend (`RESEND_API_KEY`). The base URL is `RESEND_API_BASE`, default `https://api.resend.com`, so tests can point at a local mock.
- Every outbound message carries our own `Message-ID: <m.<messageId>@kmidshackportal.com>`.
- Staff conversations use `Reply-To: support+<replyToken>@kmidshackportal.com`, so a reply finds its conversation even if the mail client drops the threading headers.
- Every send uses an `Idempotency-Key` (the message's own key), so a retry or a double click never sends twice.
- Bulk email is one private message per recipient (nobody sees anyone else's address), queued in `email_messages`. It is sent in small batches that respect Resend's rate limit, `RESEND_RATE_PER_SEC`, default 2. Temporary failures are retried with backoff up to 5 attempts, then marked failed.
- Resend webhooks (`/api/email/resend-webhook`, Svix-signed, `RESEND_WEBHOOK_SECRET`) move messages through sent, delivered, delayed, bounced and complained. Each webhook is processed once (keyed by `svix-id` in `email_events`).
- A hard bounce or a complaint adds the address to `email_suppressions`. Bulk email has a signed unsubscribe link and a `List-Unsubscribe` header, and unsubscribing suppresses bulk mail only. Conversation replies still go through, because the person wrote to us.
- The queue is worked right after enqueueing (Next `after()`), and by `GET /api/email/dispatch` with `Authorization: Bearer $EMAIL_DISPATCH_SECRET`, for a scheduler to call every minute.

## Threading (inbound)

An inbound message joins a conversation by, in order:

1. a `support+<token>@` or `help+<token>@` recipient,
2. `In-Reply-To` / `References` matching a stored `Message-ID`,
3. otherwise a new conversation in the mailbox it was addressed to.

A reply to a bulk email turns that recipient's broadcast thread into a normal conversation. Each message is stored once, keyed by its `Message-ID`; a message without one is keyed by a hash of its sender, date and subject.

## Permissions (`canEmail` in `src/lib/policy.ts`, page grid key `email`)

| | Owner | Admin | Head | Member, Advisor |
| --- | --- | --- | --- | --- |
| Read inboxes, reply, write to one person or one team, notes, assign, resolve | yes | yes | yes | no |
| Bulk email (groups, tracks), sender settings, integrations, shared templates | yes | yes | no | no |

Every message records `sentById`. Internal notes live in `email_notes` and are never part of an outgoing message.

## Environment

| Variable | Where | Purpose |
| --- | --- | --- |
| `RESEND_API_KEY` | portal | send |
| `MAIL_FROM` | portal | automated sender, e.g. `KMIDS Hack Portal <no-reply@kmidshackportal.com>` |
| `MAIL_SUPPORT_FROM` | portal | conversation sender, default `KMIDS Hack Portal Support <support@kmidshackportal.com>` |
| `RESEND_WEBHOOK_SECRET` | portal | verifies Resend webhooks (`whsec_…`) |
| `INBOUND_EMAIL_SECRET` | portal + Worker | signs Worker → portal posts |
| `EMAIL_DISPATCH_SECRET` | portal | guards `/api/email/dispatch` |
| `GMAIL_FORWARD_TO` | Worker | `kmidshackportal@gmail.com` (must stay a verified destination) |
| `PORTAL_INBOUND_URL` | Worker | `https://<portal>/api/email/inbound` |

## Code map

| Part | Files |
| --- | --- |
| Data | `prisma/schema.prisma` (Email*), migration `20261128120000_email_workspace` |
| Permissions | `canEmail` in `src/lib/policy.ts`, page key `email` in `src/lib/pages.ts` |
| Outbound | `src/lib/email/resend.ts`, `render.ts`, `recipients.ts`, `outbox.ts`, `src/lib/actions/email.ts`, `src/app/api/email/{resend-webhook,dispatch,unsubscribe}` |
| Inbound | `workers/email-inbound/`, `src/lib/email/threading.ts`, `src/lib/email/inbound.ts`, `src/app/api/email/inbound` |
| Workspace UI | `src/app/(app)/email/**`, `src/components/email/**`, `src/lib/actions/email-workflow.ts`, `src/app/api/email/{stream,changes}` |

## Deploying the inbound Worker

Do these once, from a machine with Node 20 or newer. Nothing here sends mail.

1. Install: `cd workers/email-inbound && npm install`.
2. Log in to Cloudflare: `npx wrangler login`.
3. Open `wrangler.toml` and set `PORTAL_INBOUND_URL` to `https://<portal host>/api/email/inbound`. `GMAIL_FORWARD_TO` stays `kmidshackportal@gmail.com`.
4. Create a long random secret (at least 32 characters), then store it in the Worker: `npx wrangler secret put INBOUND_EMAIL_SECRET`. Set the same value as `INBOUND_EMAIL_SECRET` on the portal and redeploy the portal.
5. Deploy: `npx wrangler deploy`.
6. In the Cloudflare dashboard, open the domain, then Email, Email Routing.
   1. Settings: turn on Subaddressing, so `support+<token>@` is delivered to the `support@` rule.
   2. Routing rules: edit the `help@` rule and the `support@` rule. Change the action from "Send to an email" to "Send to a Worker" and pick `kmids-email-inbound`. Gmail forwarding continues, because the Worker forwards each message first.
   3. Destination addresses: keep `kmidshackportal@gmail.com` listed and verified. `message.forward` only works for verified destinations.
7. Do not add Resend inbound MX records at the root domain. Cloudflare Email Routing owns the root MX records, and only one receiver can.
8. Verify: send a mail from a personal address to `support@kmidshackportal.com`. It must arrive in Gmail and appear as a new conversation in the portal inbox within a minute. Reply from the portal and answer that reply: the answer must join the same conversation. Use `npx wrangler tail` to read Worker logs.

To test the portal without Cloudflare: `node scripts/send-test-inbound.mjs <url> <secret> <from> <to> <subject> [inReplyTo]`.

A failed post to the portal never bounces mail. The Worker retries twice (1 s, 3 s) and then gives up; the Gmail copy remains.

## Going live (checklist)

Nothing below can be done from the code alone. Until every step passes, the email feature is built and tested locally but **not verified live**.

1. **Render environment:** add these to the portal service, then redeploy:
   - `RESEND_WEBHOOK_SECRET` (step 2)
   - `INBOUND_EMAIL_SECRET` (any random 32+ characters, the same value as the Worker's)
   - `EMAIL_DISPATCH_SECRET` (random 32+ characters)
   - `MAIL_SUPPORT_FROM="KMIDS Hack Portal Support <support@kmidshackportal.com>"`
   - `APP_URL=https://<portal domain>`
   - Keep `RESEND_API_KEY` and `MAIL_FROM` as they are.
2. **Resend webhook:** in Resend → Webhooks, add `https://<portal domain>/api/email/resend-webhook` for the events `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained` and `email.failed`. Copy its signing secret (`whsec_…`) into `RESEND_WEBHOOK_SECRET`.
3. **Inbound Worker:** follow "Deploying the inbound Worker" above. Set `PORTAL_INBOUND_URL` to `https://<portal domain>/api/email/inbound`.
4. **Queue safety net:** have a scheduler (cron-job.org, a GitHub Action or a Render cron job) call `GET https://<portal domain>/api/email/dispatch` with `Authorization: Bearer $EMAIL_DISPATCH_SECRET` every minute. Mail normally goes out straight away; this only picks up retries.
5. **Live test.** Use the organizers' own addresses only, never participants.
   1. In Email → Settings, send a test email to a personal address you control.
   2. Confirm it arrives, and that Settings shows a recent Resend event and the message shows **Delivered**.
   3. Reply to it from that mailbox. Confirm the reply appears in the same conversation in the portal without refreshing, and that a copy is in `kmidshackportal@gmail.com`.
   4. Reply again from the portal and confirm it arrives threaded in the mail client.
   5. Write a fresh email to `help@` from another address. Confirm it opens a new help@ conversation.

### Tested locally (MariaDB, a mock Resend server, the real Worker code)

Each of these passed:

- **Inbound:** the Worker forwarded a copy to Gmail first and posted a signed copy to the portal. A new message created a conversation and kept its attachment. A duplicate delivery was stored once, and a bad signature was refused.
- **Staff reply:** a reply sent from the browser reached Resend exactly once. It came from support@, with the private `support+token` reply address and our Message-ID.
- **Delivery webhooks:** delivered status showed, a replayed webhook was ignored, and a late "sent" event did not overwrite "delivered".
- **External replies:** a reply matched by the token, or by `In-Reply-To` alone, joined the right conversation. It appeared on an open page without a refresh, and the second staff reply threaded correctly.
- **Staff workflow:** another staff member's open page showed "replied" when someone else answered. Internal notes were saved and never sent, and resolving worked.
- **Private copies:** a message to two addresses went out as two private copies. A bulk send to 6 teams made 6 private messages, each with its tokens filled in and a List-Unsubscribe header.
- **Unsubscribe:** the link worked, and a tampered link was refused.
- **Failures:** when Resend was unreachable, the message stayed queued, then retried and sent. A hard bounce suppressed the address, and the next send was skipped.
- **Permissions:** members are refused. Heads cannot open bulk email or settings. The dispatch endpoint refuses requests without its secret.
