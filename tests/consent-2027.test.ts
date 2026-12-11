import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONSENT_EVENT,
  DRAFT_ROUND1,
  DRAFT_ROUND2,
  PREVIOUS_DRAFTS,
  ageOn,
  consentPartState,
  consentStatus,
  formatDue,
  validateConsentEntry,
} from "../src/lib/competition/consent";
import {
  ARCHIVED_CONSENT_FORM_ID,
  ARCHIVED_CONSENT_SHORT,
  CONSENT_INTRO_SENTENCE,
  CONSENT_RULE,
  CONSENT_SECTION_INTRO,
  DATE_FIXES,
  ONE_SCHOOL_CONFIRM,
  approve2027,
  updateConsentCopy,
  updateConsentText,
} from "../src/lib/competition/upgrade-consent";
import { buildTemplate } from "../src/lib/competition/templates";
import { RULES_V2 } from "../src/lib/competition/rules-v2";
import { parseSettings } from "../src/lib/competition/schema";
import wording from "../src/lib/competition/v2-wording.json";
import { DEFAULT_CONTENT } from "../src/lib/site/content";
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

test("the approved 2027 wording names the theme and the final dates, without the 2026 release clauses", () => {
  for (const draft of [DRAFT_ROUND1, DRAFT_ROUND2]) {
    assert.doesNotMatch(draft, /DRAFT/);
    assert.match(draft, /20 or older on the day they sign may sign alone/);
    assert.ok(draft.includes(CONSENT_EVENT.theme));
    assert.doesNotMatch(draft, /liabilit|medical cost|property damage|—/i);
    assert.doesNotMatch(draft, archived);
  }
  assert.equal(CONSENT_EVENT.finalDates, "20–21 March 2027");
  assert.ok(DRAFT_ROUND2.includes(CONSENT_EVENT.finalDates));
  assert.match(DRAFT_ROUND2, /Saturday 20 March 2027.*Sunday 21 March 2027/);
  assert.match(DRAFT_ROUND2, /### 4\. Health and emergencies/);
  // Round 1 is online only.
  assert.match(DRAFT_ROUND1, /online only/);
  assert.doesNotMatch(DRAFT_ROUND1, /20–21 March|on-site final on/);
  assert.match(DRAFT_ROUND1, /before registration closes at 17:00 Bangkok time on 14 February 2027/);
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

// ---------------------------------------------------------------------------
// Organizer decisions of 11 December 2026
// ---------------------------------------------------------------------------

const minor = {
  dateOfBirth: "2010-05-01",
  guardianName: "Fictional Parent",
  relationship: "Mother",
  guardianPhone: "+66 81 000 0000",
  guardianEmail: "parent@example.test",
  agreed: true,
};
const safety = {
  emergencyName: "Fictional Aunt",
  emergencyPhone: "+66 82 000 0000",
  pickup: "guardian",
  pickupName: "",
  media: "no",
  medical: "",
  firstAid: true,
  conduct: true,
};

test("ages are whole years on the day of signing", () => {
  assert.equal(ageOn("2009-02-14", "2027-02-13"), 17);
  assert.equal(ageOn("2009-02-14", "2027-02-14"), 18);
  assert.equal(ageOn("2009-02-30", "2027-02-14"), null);
  assert.equal(ageOn("", "2027-02-14"), null);
});

test("members under 20 need a guardian; members 20 or older may sign alone", () => {
  const under = validateConsentEntry(1, { ...minor, guardianName: "" }, "2027-01-10");
  assert.equal(under.ok, false);
  const withGuardian = validateConsentEntry(1, minor, "2027-01-10");
  assert.ok(withGuardian.ok && !withGuardian.data.adult && withGuardian.data.guardian?.guardianName === "Fictional Parent");
  const adult = validateConsentEntry(1, { dateOfBirth: "2007-01-10", agreed: true }, "2027-01-10");
  assert.ok(adult.ok && adult.data.adult && adult.data.guardian === null);
  // An 18 or 19 year old, and the day before a 20th birthday, still need a guardian.
  assert.equal(validateConsentEntry(1, { dateOfBirth: "2008-01-01", agreed: true }, "2027-01-10").ok, false);
  assert.equal(validateConsentEntry(1, { dateOfBirth: "2007-01-11", agreed: true }, "2027-01-10").ok, false);
  assert.equal(validateConsentEntry(1, { dateOfBirth: "2007-01-01", agreed: false }, "2027-01-10").ok, false);
  assert.equal(validateConsentEntry(1, { ...minor, dateOfBirth: "" }, "2027-01-10").ok, false);
});

test("Round 2 asks for on-site safety details", () => {
  assert.equal(validateConsentEntry(2, minor, "2027-03-10").ok, false);
  const ok = validateConsentEntry(2, { ...minor, ...safety }, "2027-03-10");
  assert.ok(ok.ok && ok.data.round2?.pickup === "guardian" && ok.data.round2.media === "no");
  assert.equal(validateConsentEntry(2, { ...minor, ...safety, pickup: "other" }, "2027-03-10").ok, false);
  const named = validateConsentEntry(2, { ...minor, ...safety, pickup: "other", pickupName: "Fictional Uncle" }, "2027-03-10");
  assert.ok(named.ok && named.data.round2?.pickupName === "Fictional Uncle");
  assert.equal(validateConsentEntry(2, { ...minor, ...safety, firstAid: false }, "2027-03-10").ok, false);
  assert.equal(validateConsentEntry(2, { ...minor, ...safety, media: "" }, "2027-03-10").ok, false);
  // Round 1 ignores the Round 2 questions.
  const r1 = validateConsentEntry(1, minor, "2027-01-10");
  assert.ok(r1.ok && r1.data.round2 === null);
});

test("boot approval fills untouched wording and due dates once, and keeps organizer text", () => {
  const fresh = approve2027(parseSettings({}), 2027);
  assert.equal(fresh.consentRound1Text, DRAFT_ROUND1);
  assert.equal(fresh.consentRound2Text, DRAFT_ROUND2);
  assert.equal(fresh.consentRound1Due, "2027-02-14");
  assert.equal(fresh.consentRound2Due, "2027-03-17");
  assert.equal(fresh.consentApproved, true);
  assert.equal(fresh.consent2027Applied, true);

  const oldDraft = approve2027(parseSettings({ consentRound1Text: PREVIOUS_DRAFTS[0], consentRound2Text: PREVIOUS_DRAFTS[1] }), 2027);
  assert.equal(oldDraft.consentRound1Text, DRAFT_ROUND1);
  assert.equal(oldDraft.consentApproved, true);

  const custom = approve2027(parseSettings({ consentRound1Text: "Our own text", consentRound1Due: "2027-02-01" }), 2027);
  assert.equal(custom.consentRound1Text, "Our own text");
  assert.equal(custom.consentRound1Due, "2027-02-01");
  assert.equal(custom.consentApproved, false);

  // Runs once: an organizer who later withdraws approval is not overruled.
  const withdrawn = { ...fresh, consentApproved: false };
  assert.deepEqual(approve2027(withdrawn, 2027), withdrawn);
  // Already approved with the age-18 wording: the wording moves, approval and dates stay.
  const age18 = { ...fresh, consentRound1Text: PREVIOUS_DRAFTS[PREVIOUS_DRAFTS.length - 2], consentRound2Text: "Staff text" };
  assert.match(age18.consentRound1Text, /18 or older/);
  const moved = approve2027(age18, 2027);
  assert.equal(moved.consentRound1Text, DRAFT_ROUND1);
  assert.equal(moved.consentRound2Text, "Staff text");
  assert.equal(moved.consentApproved, true);
  // A text staff emptied on purpose is not refilled.
  assert.equal(approve2027({ ...fresh, consentRound1Text: "" }, 2027).consentRound1Text, "");
  // Other years are left alone.
  assert.deepEqual(approve2027(parseSettings({}), 2028), parseSettings({}));
});

test("the final is 20–21 March 2027 everywhere, and saved copy is moved too", () => {
  const sources = [JSON.stringify(buildTemplate("internal")), JSON.stringify(buildTemplate("external")), RULES_V2, JSON.stringify(DEFAULT_CONTENT)];
  for (const text of sources) {
    assert.doesNotMatch(text, /21 ?[-–] ?22 March|21 to 22 March|22 March|22nd March|March 21 2027/);
  }
  assert.match(RULES_V2, /\*\*20 March 2027: Project Development Day/);
  assert.match(RULES_V2, /\*\*21 March 2027: Presentation & Award Day/);
  assert.equal(
    updateConsentText("After the organizers confirm your registration, each member signs the consent form in the portal, with a parent or guardian if they are under 18. We email the link to every member."),
    CONSENT_INTRO_SENTENCE,
  );
  for (const [from, to] of DATE_FIXES) {
    assert.equal(updateConsentText(`x ${from} y`), `x ${to} y`);
    assert.equal(updateConsentText(`x ${to} y`), `x ${to} y`);
  }
  assert.equal(formatDue("2027-02-14"), "14 February 2027");
  assert.equal(formatDue(""), "");
});
