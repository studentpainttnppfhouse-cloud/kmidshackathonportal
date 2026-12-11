# Google sign-in ("Continue with Google") setup

The sign-in page shows a **Continue with Google** button when these four environment variables are set:
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`, `AUTH_URL`. Without them the button is hidden and
the existing email sign-in keeps working.

Google only proves which email address the person controls. That verified address is then run through the
existing sign-in rules (Owner bootstrap, direct invite, school-domain access request, blocked screens), so the
Google identity is linked to the existing user/applicant record **by email**. Google accounts with an unverified
email are rejected.

**Callback path (exact):** `/api/auth/callback/google`

| Environment | Authorized JavaScript origin | Authorized redirect URI |
|---|---|---|
| Production | `https://YOUR-PROJECT.vercel.app` (or your custom domain) | `https://YOUR-PROJECT.vercel.app/api/auth/callback/google` |
| Local | `http://localhost:3000` | `http://localhost:3000/api/auth/callback/google` |

Replace `YOUR-PROJECT.vercel.app` with the real production domain. No trailing slash on origins.

---

## A. Google Cloud Console

1. Go to <https://console.cloud.google.com/> and sign in with the Google account that should own this.
2. Top bar project picker > **New Project**. Name it (e.g. `kmids-hackathon-portal`), click **Create**, then select it.
3. Left menu > **APIs & Services > OAuth consent screen** (newer console: **Google Auth Platform > Branding / Audience**).
   1. Click **Get started** (if shown).
   2. **App name:** `KMIDS Hackathon Portal`. **User support email:** pick your email. Next.
   3. **Audience / User type:** **External**. Next. (Choose Internal only if every user is in your own Google Workspace org.)
   4. **Contact information:** enter a developer contact email. Agree to the policy, **Create**.
4. **Scopes** (Data Access / "Add or remove scopes"): add `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`
   (shown as `openid`, `email`, `profile`). These are non-sensitive, so no Google verification is needed. Save.
5. **Audience > Publishing status:**
   - While **Testing**, only listed **Test users** can sign in (max 100). Click **Add users** and add each Gmail address.
   - To let anyone sign in, click **Publish app > Confirm** (status "In production"). With only the basic scopes above this does not require a review.
6. Left menu > **APIs & Services > Credentials** (newer console: **Google Auth Platform > Clients**) > **Create credentials > OAuth client ID**.
   1. **Application type:** **Web application**. **Name:** `Portal web`.
   2. **Authorized JavaScript origins** > **Add URI**, add both:
      - `https://YOUR-PROJECT.vercel.app`
      - `http://localhost:3000`
   3. **Authorized redirect URIs** > **Add URI**, add both:
      - `https://YOUR-PROJECT.vercel.app/api/auth/callback/google`
      - `http://localhost:3000/api/auth/callback/google`
   4. **Create**. Copy the **Client ID** and **Client secret** (the secret can be viewed again later under the client).
7. Changes to origins/redirect URIs can take a few minutes (occasionally longer) to apply.

## B. Vercel

1. Generate the auth secret locally: `openssl rand -base64 32` and copy the output.
2. Vercel dashboard > your project > **Settings > Environment Variables**. Add each of these (mark the secrets as **Sensitive** if offered):

   | Name | Value | Environments |
   |---|---|---|
   | `GOOGLE_CLIENT_ID` | Client ID from step A6 | Production (+ Preview if used, see caveat) |
   | `GOOGLE_CLIENT_SECRET` | Client secret from step A6 | Production (+ Preview) |
   | `AUTH_SECRET` | output of `openssl rand -base64 32` | Production, Preview, Development |
   | `AUTH_URL` | `https://YOUR-PROJECT.vercel.app` (no trailing slash) | Production only |

3. **Redeploy**: env vars apply only to new deployments. Deployments tab > latest deployment > **...** > **Redeploy**
   (or push a commit).
4. Open `https://YOUR-PROJECT.vercel.app/signin`. The **Continue with Google** button should be visible.

### Local development

Copy `.env.example` to `.env.local`, fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`, and set
`AUTH_URL=http://localhost:3000`. Run `npm run dev`.

### Preview deployment caveat

Every Vercel preview has a different URL (`https://project-git-branch-team.vercel.app`), and Google requires each
redirect URI to be registered **exactly**; wildcards are not allowed. So Google sign-in will fail on previews with
`redirect_uri_mismatch` unless you either:

- register that specific preview URL's `/api/auth/callback/google` in Google Cloud (fine for one long-lived preview), or
- use a stable preview alias/custom domain for the branch and register that, or
- skip Google on previews (leave `GOOGLE_CLIENT_ID` unset for the Preview environment; the button is hidden and email sign-in still works).

Do **not** set `AUTH_URL` for Preview unless it equals the preview's own URL; when `AUTH_URL` is unset the app
builds the redirect URI from the request host.

---

## Troubleshooting

**`Error 400: redirect_uri_mismatch`**
The redirect URI the app sent is not in the client's list. The URI is `AUTH_URL` + `/api/auth/callback/google`.
Check: scheme (`https` vs `http`), exact host (www vs non-www, preview vs production), no trailing slash, and that
`AUTH_URL` in Vercel matches the domain you are visiting. The error page's "error details" shows the exact URI sent;
add that. Wait a few minutes after saving.

**`Access blocked: this app's request is invalid` / `Error 400: invalid_request`**
Usually the same cause as above, or the consent screen is incomplete (missing app name/support email). Fill in the consent screen.

**`Access blocked: <app> has not completed the Google verification process` / `Error 403: access_denied`**
The consent screen is in **Testing** and the user is not a test user. Add them under Audience > Test users, or **Publish app**.

**Lands on `/signin?error=google_failed`**
Check Vercel function logs for `[google-oauth]`. Common causes: wrong `GOOGLE_CLIENT_SECRET`; `AUTH_SECRET` changed
mid-flow; cookies blocked; `AUTH_URL` differs from the domain used to start sign-in (the state cookie is host-scoped).

**`/signin?error=google_not_configured` or no button**
One of `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` is missing in that Vercel environment, or you have not redeployed since adding it.

**`/signin?error=google_refused`**
The Google address is not a school address and has no invite. Ask the Owner for an invite for that Gmail address (or use an @school address).
After sign-in, accounts awaiting approval land on the normal "Access requested" screen.

**`invalid_client` / `unauthorized_client`**
Client ID/secret mismatch or the client was deleted. Re-copy both from Credentials and redeploy.
