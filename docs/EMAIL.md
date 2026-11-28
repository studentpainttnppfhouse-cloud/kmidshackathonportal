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
