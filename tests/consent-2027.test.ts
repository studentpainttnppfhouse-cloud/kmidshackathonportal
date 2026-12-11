import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONSENT_EVENT,
  DRAFT_ROUND1,
  DRAFT_ROUND2,
  consentPartState,
  consentStatus,
} from "../src/lib/competition/consent";
import {
  ARCHIVED_CONSENT_FORM_ID,
  ARCHIVED_CONSENT_SHORT,
  CONSENT_INTRO_SENTENCE,
  CONSENT_RULE,
  CONSENT_SECTION_INTRO,
  ONE_SCHOOL_CONFIRM,
  updateConsentCopy,
  updateConsentText,
} from "../src/lib/competition/upgrade-consent";
import { buildTemplate } from "../src/lib/competition/templates";
import { RULES_V2 } from "../src/lib/competition/rules-v2";
import { parseSettings } from "../src/lib/competition/schema";
import wording from "../src/lib/competition/v2-wording.json";
import { LINE_GROUP_URL, INSTAGRAM_URL } from "../src/lib/competition/community";
import { qrMatrix } from "../src/lib/qr";

const archived = /forms\.gle\/JJTrhBLV74cLZ9Y99|1FAIpQLSeZvRHktcgnj4eScoDSMdepUV02m3ZjXuM68dUDnx6BHkBX4Q/;

// Fictional settings for the gate checks.
const published = parseSettings({ consentApproved: true, consentRound1Text: DRAFT_ROUND1, consentRound2Text: DRAFT_ROUND2 });
const unpublished = { ...published, consentApproved: false };

test("Round 1 stays closed until staff accept the registration and the organizers publish", () => {
  assert.equal(consentPartState(1, published, { registrationStatus: "registered", finalist: false }).open, false);
  assert.equal(consentPartState(1, unpublished, { registrationStatus: "accepted", finalist: false }).open, false);
  assert.equal(consentPartState(1, published, { registrationStatus: "accepted", finalist: false }).open, true);
});

test("Round 2 stays closed until finalist selection and publication", () => {
  assert.equal(consentPartState(2, published, { registrationStatus: "accepted", finalist: false }).open, false);
  assert.equal(consentPartState(2, unpublished, { registrationStatus: "accepted", finalist: true }).open, false);
  assert.equal(consentPartState(2, published, { registrationStatus: "accepted", finalist: true }).open, true);
});

test("one member signing leaves the other members and Round 1 untouched", () => {
  const round1 = { members: { "1": { signedAt: "2027-01-05T03:00:00Z" }, "2": { signedAt: "2027-01-05T04:00:00Z" } } };
  const round2 = { members: { "2": { signedAt: "2027-03-10T03:00:00Z" } } };
  assert.deepEqual(consentStatus(round1, 3).perMember.map((m) => m.signed), [true, true, false]);
  assert.deepEqual(consentStatus(round2, 3).perMember.map((m) => m.signed), [false, true, false]);
  // Round 2 is its own record: Round 1 counts do not move.
  assert.equal(consentStatus(round1, 3).signedCount, 2);
});

test("the 2027 drafts name the theme and the published final dates, without the 2026 release clauses", () => {
  for (const draft of [DRAFT_ROUND1, DRAFT_ROUND2]) {
    assert.match(draft, /^DRAFT: to be approved/);
    assert.ok(draft.includes(CONSENT_EVENT.theme));
    assert.doesNotMatch(draft, /liabilit|medical cost|property damage|—/i);
    assert.doesNotMatch(draft, archived);
  }
  assert.ok(DRAFT_ROUND2.includes(CONSENT_EVENT.finalDates));
  assert.match(DRAFT_ROUND2, /Finalist confirmation form/);
});

test("registration forms and rules no longer link to the archived 2026 form", () => {
  for (const track of ["internal", "external"] as const) {
    const text = JSON.stringify(buildTemplate(track));
    assert.doesNotMatch(text, archived);
    assert.doesNotMatch(text, /has completed the participant consent form/);
    assert.ok(text.includes(CONSENT_SECTION_INTRO));
    assert.ok(text.includes(ONE_SCHOOL_CONFIRM));
  }
  assert.doesNotMatch(RULES_V2, archived);
  assert.ok(RULES_V2.includes(CONSENT_RULE));
  assert.doesNotMatch(JSON.stringify(wording), archived);
});

test("saved copy is updated in place and only where it matches an old default", () => {
  const saved = {
    intro: `Up to three teams may compete per school. Each member must [complete the consent form](${ARCHIVED_CONSENT_SHORT}). KMIDS students do not need to upload identification.`,
    externalIntro: `Each member must [complete the consent form](${ARCHIVED_CONSENT_SHORT}) and upload one student ID card, national ID card or passport.`,
    section: `Each participant must [complete the consent form](${ARCHIVED_CONSENT_SHORT}). The representative confirms below for the team.`,
    confirm: "Each member has completed the participant consent form. We meet the one-school rule or have an exception, and our school has no more than three competing teams.",
    rule: `1.4.1. [Open the participant consent form](${ARCHIVED_CONSENT_SHORT})`,
    custom: `Organizer note: see [our form](https://docs.google.com/forms/d/e/${ARCHIVED_CONSENT_FORM_ID}/viewform).`,
    untouched: "Bring your laptop charger.",
  };
  const next = updateConsentCopy(saved);
  assert.ok(next.intro.includes(CONSENT_INTRO_SENTENCE));
  assert.ok(next.intro.endsWith("KMIDS students do not need to upload identification."));
  assert.ok(next.externalIntro.startsWith("Each member uploads one student ID card"));
  assert.equal(next.section, CONSENT_SECTION_INTRO);
  assert.equal(next.confirm, ONE_SCHOOL_CONFIRM);
  assert.equal(next.rule, CONSENT_RULE);
  assert.equal(next.custom, "Organizer note: see our form (signed in the portal once your registration is confirmed).");
  assert.equal(next.untouched, saved.untouched);
  assert.doesNotMatch(JSON.stringify(next), archived);
  // A second run changes nothing.
  assert.deepEqual(updateConsentCopy(next), next);
  assert.equal(updateConsentText("plain"), "plain");
});

test("the LINE group and Instagram links are well formed and the LINE link fits in a QR code", () => {
  assert.match(LINE_GROUP_URL, /^https:\/\/line\.me\/ti\/g2\/[A-Za-z0-9_-]+$/);
  assert.equal(INSTAGRAM_URL, "https://www.instagram.com/kmidshack/");
  assert.ok(qrMatrix(LINE_GROUP_URL));
});
