# kmids-email-inbound

Cloudflare Email Worker for `help@` and `support@`. It forwards each message to Gmail first, then parses it and posts it, signed, to the portal at `/api/email/inbound`. It never rejects mail.

Deploy steps are in `docs/EMAIL.md`, section "Deploying the inbound Worker".

    npm install
    npx wrangler login
    npx wrangler secret put INBOUND_EMAIL_SECRET
    npx wrangler deploy
