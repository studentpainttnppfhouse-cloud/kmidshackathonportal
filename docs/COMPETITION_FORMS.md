# Competition forms (2027 Round 1)

The internal and external Round 1 registration forms are built into the portal's Forms module. They follow `KMIDS_2027_Website_Forms_Plan_and_AI_Instructions.md` (27 November 2026). Per Paint's later request, the external form also asks every member for a national ID card (or passport) and a ปพ.7. The internal form does not (both questions start switched off there; an admin can switch them on under Edit wording).

## Where things are

| Piece | File |
| --- | --- |
| Question wording (the templates) | `src/lib/competition/templates.ts` |
| Shape, validator, Drive link and team ID rules | `src/lib/competition/schema.ts` |
| Install as drafts (runs on every boot, idempotent) | `src/lib/competition/install.ts`, `scripts/db-bootstrap.ts` |
| Registration, Round 1, finalist and lost-link actions | `src/lib/actions/competition-public.ts` |
| Staff actions (settings, publish, review, reopen) | `src/lib/actions/competition-admin.ts` |
| Who may do what | `canCompetition()` in `src/lib/policy.ts` |
| CSV layout | `src/lib/competition/export.ts` |
| Tables | `competition_workflows`, `competition_teams`, `competition_submissions`, `competition_counters` |

## Flow

1. Both forms install as **private drafts**. A draft has no working public link (`/f/...` returns 404).
2. An admin fills in **Organizer settings**. Publishing stays disabled until every item marked "needed to publish" is set: opening and closing times, the closing time confirmed, the rules and privacy links, and the reviewer access method. Internal also needs the deadline confirmed. External also needs the payee, a bank account, PromptPay ID or QR, the refund policy, and the cap decision.
3. The owner presses **Publish**. The form takes registrations only between the opening and closing times (Bangkok time).
4. A team registers (internal A → C → D, external A → B → C → D → E). The server gives it the next ID for its track (`internal01`, `external01`, and so on) inside a transaction, so two registrations at the same moment never share a number. A retried submit returns the same team.
5. The receipt shows a **private team link** (a 256-bit secret, stored only as a hash). It is also emailed to Member 1 when Resend is set up. Lost links are re-sent to Member 1's inbox from `/f/<form>/recover`, and are never shown on screen there.
6. Through that link the team submits **Part F**: one Google Drive folder link plus the declarations. After a review step it is final and locked on the server.
7. Staff record that they made an organizer copy of the folder ("Record archive"). A saved link does not freeze Drive files.
8. **Stage H** (finalist confirmation) stays off until the owner turns it on. That needs the guardian consent text first. Even then, only teams marked as finalists can open it.

## Access

| | Owner | Admin | Head | Member, Advisor, signed out |
| --- | --- | --- | --- | --- |
| See forms, teams, export registrations and Round 1 | yes | yes | yes | no |
| Change review statuses (payment, access checked, notes) | yes | yes | yes | no |
| Edit wording and settings, choose finalists, export H | yes | yes | no | no |
| Open national ID and ปพ.7 files | yes | yes | no | no |
| Publish or take down | yes | if the owner delegates | no | no |
| Turn on stage H, reopen a locked entry (logged, with a reason) | yes | no | no | no |

## Still to decide

These are listed on each form's page and are never guessed: payee and QR, refund policy, the cap and how it is counted, the closing time, the internal deadline, the rules and privacy links, the reviewer access method, the guardian consent text, and the final prompt and AI rules.

## Consent (2027 update, 11 December 2026)

Consent is signed inside the portal. The archived 2026 Google Form (`forms.gle/JJTrhBLV74cLZ9Y99`) is no longer linked from registration, the rules or the homepage.

| Part | Opens when | Where teams sign |
| --- | --- | --- |
| Part 1, Round 1 (online qualifier) | Staff set the registration to **accepted** and the consent wording is approved | Applicant portal (My application, step 4) or the team link emailed to every member |
| Part 2, on-site final | Staff mark the team as a **finalist** and the wording is approved | Applicant portal (step 7) or the emailed team link |

- Each member signs on their own card. Members under 20 sign with a parent or guardian; members 20 or older sign alone. One member signing never changes another member's record, and Part 2 is a separate record from Part 1.
- Every new signature stores the exact text that was signed (`signedText`), so later edits to the wording never change what a family agreed to.
- The 2027 drafts live in `src/lib/competition/consent.ts` (`DRAFT_ROUND1`, `DRAFT_ROUND2`). Staff load them with "Insert draft". Saved organizer text always wins over the drafts.
- Registration no longer asks the representative to confirm that every member "has completed the participant consent form". The question keeps its ID (`I-D01`, `E-D01`) so existing registrations and exports still line up; only the wording changed.
- `scripts/db-bootstrap.ts` runs `applyConsent2027` (`src/lib/competition/upgrade-consent.ts`) on every boot. It swaps the old default consent sentences in saved forms, the in-form rules pop-up and the homepage, and leaves organizer edits and saved consent wording alone.
- After registering, teams see the LINE group (link and QR code) on My application, on the team page and in the team-link email. The link is in `src/lib/competition/community.ts`.

### Organizer decisions (11 December 2026)

- **Final dates:** 20–21 March 2027 everywhere (rules, website, forms, emails, countdown). The boot step also moves the dates in saved copy.
- **Wording approved.** The approved 2027 wording is in `DRAFT_ROUND1` and `DRAFT_ROUND2`. On the first boot after this change, `approve2027` puts it into each 2027 form whose consent text is empty or an old default, fills empty due dates and ticks approval. It runs once per form (`consent2027Applied`), so staff can still edit the text or withdraw approval later. A form with staff-written text keeps it and is not auto-approved.
- **Deadlines:** Round 1 is due before registration closes (14 February 2027, 17:00 Bangkok). Round 2 is due with the finalist confirmation (17 March 2027), confirmed by the organizer. Both are shown to teams; they do not lock the form.
- **Adults sign alone.** Every member enters their date of birth. A member who is 20 or older on the day of signing (the age of majority in Thailand, confirmed by the organizer; first set at 18) signs alone, with no guardian details or guardian signature. Anyone younger signs with a parent or guardian.
- **Round 1 is online only.** Its wording covers taking part online, judging, data use and the rules, with no travel or on-site activity.
- **Round 2 is the fuller form.** Its wording has sections on attendance, travel, supervision and conduct, health and emergencies, photos and video, and personal information. The form also asks for an emergency contact, how the member goes home after each day (and who picks them up), a yes or no choice on photos and video, optional medical, medication or allergy notes, and two extra confirmations (first aid and following the rules). Only admins and the owner see the date of birth and these details on the staff page.
- **Still held back:** the 2026 liability release, medical costs and property damage clauses, pending school approval.

## Deleting a team (owner only)

A test or duplicate registration can be removed from the team's staff page (Delete team). The owner types the team ID and a reason, both are logged. The team's entries, consent records and judge scores are deleted, its files are soft-deleted, and a linked applicant application goes back to an editable draft. If it was the newest team on its track, the next registration reuses its number.

## AI payment slip check (external track)

After an external team registers, Gemini reads the uploaded slip and staff see the result on the team's page under "Payment slip check (AI)". Staff can press "Check again" at any time.

- **A hint, never a decision.** It compares the amount, recipient name, masked account number, date and reference with what the school expects and what the team typed, and lists visible signs of editing. It never changes payment status.
- **Failsafe by design.** It runs only after the registration is saved and the team has its answer (`after()`), every step is wrapped, and `runSlipCheck` never throws. No key, no quota, a timeout (25 s) or a Gemini error only shows as "Not checked" or "Check did not finish" on that card. Registration, payment review and everything else carry on.
- **No database change.** The result is stored as a `competition_submissions` row with stage `SLIP`, which every other query filters out. Deleting a team removes it too.
- **Cost guard.** At most 250 checks a day across the portal, and 20 re-checks an hour per staff member. Slips given as a link are not fetched; staff open those by hand.
- **Key.** The same Gemini key as the staff assistant: Settings → AI (stored encrypted), or `GEMINI_API_KEY` as a fallback. Use a key from a Google Cloud project with billing turned on, so Google does not use the slips to improve its products.
