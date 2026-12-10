import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal-page";
import { HELP_EMAIL, SUPPORT_EMAIL } from "@/lib/site/content";

export const metadata: Metadata = { title: "Terms of Service · KMIDS Hackathon 2027" };

/*
 * DRAFT: pending review by the organisers. Sections marked EDITABLE below
 * (refunds, promotional use of names and photos, liability) are placeholders
 * of intent, not final legal wording. Have the school confirm them.
 */
export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" subtitle="KMIDS Hackathon 2027">
      <p>
        These terms apply to the KMIDS Hackathon 2027 website and portal and to taking part in the
        event. By registering a team or using the portal you agree to them. If you are under 18,
        please read them with a parent or guardian.
      </p>

      <h2>The event</h2>
      <p>
        KMIDS Hackathon 2027 is run by the KMIDS Hackathon 2027 team at King Mongkut&apos;s Institute
        of Technology Ladkrabang International Demonstration School (KMIDS), Bangkok, Thailand
        (&quot;the organisers&quot;). It has an online Round 1 and an on-site final at KMIDS. Dates,
        prizes, judging criteria and the full rules are published on the event website and may be
        updated there.
      </p>

      <h2>Who can enter</h2>
      <ul>
        <li>Entrants must be in grades 9–12 in Thailand or eligible recent graduates under rule 3.5.</li>
        <li>KMIDS students enter the Internal track. Students from other schools enter the External track.</li>
        <li>Each student can be on one team only.</li>
        <li>Teams normally come from one school. Ask the organizers about exceptions. Up to three teams per school may compete.</li>
        <li>The team in the final must be the same as in Round 1, with no substitutions.</li>
        <li>
          Students under 18 need a parent or guardian to give the consent the organisers ask for.
          The organisers may check eligibility and may reject a registration that does not qualify.
        </li>
      </ul>

      <h2>Teams and original work</h2>
      <ul>
        <li>A team has 2 to 4 students.</li>
        <li>Your project must be your team&apos;s own original idea and work.</li>
        <li>See rules 4.2 and 5.5 for AI use. Ask the organizers before using AI if the rules are unclear.</li>
        <li>Only registered members may do the work. Mentors and supervisors may offer technical guidance.</li>
        <li>Everything you submit must be true and complete. False information may lead to disqualification.</li>
      </ul>

      <h2>Fees</h2>
      <p>
        The Internal track is free. The External track costs 599 THB per team. Paying the fee does not
        guarantee a place in the final. Payment is checked against the proof you provide.
      </p>

      <h2>Refunds</h2>
      <p>
        {/* EDITABLE: the site FAQ currently says the fee is non-refundable. Confirm with the organisers. */}
        For anything about refunds, withdrawing or transferring a registration, please contact the
        organisers at <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. If the organisers
        cancel the event entirely, they will contact teams directly. See the event FAQ for the
        current position.
      </p>

      <h2>Your account</h2>
      <p>
        Keep your password private and give us accurate details. You are responsible for what happens
        under your account. Tell us at once if you think someone else has used it. We may suspend an
        account that is misused.
      </p>

      <h2>Conduct</h2>
      <ul>
        <li>Be respectful to other teams, judges, mentors, staff and volunteers, online and on site.</li>
        <li>Do not try to break, overload or gain access to parts of the portal that are not yours.</li>
        <li>Do not upload files that are unlawful, harmful or do not belong to you.</li>
        <li>Follow the school&apos;s rules and the instructions of staff at the on-site final.</li>
      </ul>
      <p>
        The organisers may warn, disqualify or remove a team or person who breaks these terms or the
        event rules. The judges&apos; decisions are final.
      </p>

      <h2>Your work and our use of it</h2>
      <p>
        {/* EDITABLE: confirm promotional use with the organisers and the school. */}
        Your team keeps ownership of its ideas and work. By taking part you allow the organisers to
        display your team name, project name and a short description, and photos or video taken at
        the event, to promote this and future KMIDS hackathons. If you or a parent or guardian do
        not want a student&apos;s photo used, tell us and we will take it down where we reasonably
        can. Do not submit material that you do not have the right to use.
      </p>

      <h2>Personal data</h2>
      <p>
        How we handle personal data is explained in our <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>Liability</h2>
      <p>
        {/* EDITABLE: have the school confirm wording. */}
        We work to keep the portal available and accurate, but it is provided as is, and we cannot
        promise it will always be free of errors or interruptions. To the extent the law allows, the
        organisers are not responsible for losses that come from using the portal or taking part,
        other than where the law says we cannot exclude responsibility. Nothing here limits any
        rights you have under Thai law.
      </p>

      <h2>Changes to these terms</h2>
      <p>
        We may update these terms, for example if the rules change. The date at the top shows the
        latest version. If you keep using the portal after a change, you accept the new terms.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about registration: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        Anything else: <a href={`mailto:${HELP_EMAIL}`}>{HELP_EMAIL}</a>.
      </p>
    </LegalPage>
  );
}
