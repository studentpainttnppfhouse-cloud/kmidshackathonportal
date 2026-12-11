import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { HELP_EMAIL, SUPPORT_EMAIL } from "@/lib/site/content";

export const metadata: Metadata = { title: "Privacy Policy · KMIDS Hackathon 2027" };

/*
 * DRAFT: written from what the code does, pending review by the organisers
 * (and the school's data protection contact) before it is relied on. Items an
 * organiser should confirm are the retention period and the hosting regions.
 */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" subtitle="KMIDS Hackathon 2027">
      <p>
        This policy explains what personal data the KMIDS Hackathon 2027 website and portal collect,
        why, who sees it and how to ask us about it. We aim to follow the Personal Data Protection
        Act of Thailand (PDPA) and to collect only what we need to run the event.
      </p>

      <h2>Who we are</h2>
      <p>
        The event is organised by the KMIDS Hackathon 2027 team at King Mongkut&apos;s Institute of
        Technology Ladkrabang International Demonstration School (KMIDS), Bangkok, Thailand. In this
        policy, &quot;we&quot; and &quot;the organisers&quot; mean that team.
      </p>

      <h2>What we collect</h2>
      <p>
        <strong>When a team registers.</strong> The representative and each member give us the details
        the registration form asks for. These include:
      </p>
      <ul>
        <li>Team name, track, and number of members.</li>
        <li>Each member&apos;s full name, nickname, school, grade level, class (for KMIDS students) and email address.</li>
        <li>A supervisor or teacher contact, if you add one: name, role, school, email and phone number.</li>
        <li>A LINE ID for the representative, if you give one.</li>
        <li>
          Each external member provides one student ID card, national ID card or passport. KMIDS members do not upload identification. No school certificate is required.
        </li>
        <li>
          For external teams, payment details: the payer&apos;s name, amount, date, time, transaction
          reference and the payment slip you upload or link. To help staff spot mistakes, an uploaded
          slip may be read by Google&apos;s Gemini AI service, which reports the amount, recipient and date
          it can see. This is only a hint for staff: a person always confirms the payment, and the AI
          never accepts or rejects a team.
        </li>
        <li>Anything you choose to tell us about access or participation support.</li>
      </ul>
      <p>
        <strong>For Round 1 and the final.</strong> The work your team submits, such as links to your
        MP4 pitch, PDF slides and one-page summary. Each participant also signs a consent form in the portal. For finalists we also collect an on-site contact
        number, an emergency contact name and phone number for each member, dietary restrictions or
        food allergies, accessibility needs, and certificate spelling corrections.
      </p>
      <p>
        <strong>Consent forms.</strong> Each member signs a consent form for Round 1 and, if the team
        reaches the final, for Round 2. Members under 20 sign with a parent or guardian. We keep the
        member&apos;s date of birth (to check who may sign alone), the guardian&apos;s name, relationship
        to the student, phone number and email address, the signatures, and the record of the consent
        given. The Round 2 form also asks for an emergency contact, how the member goes home after each
        event day, a yes or no choice about photos and video, and optional medical, medication or allergy
        notes. Only admins and event staff who need these details to keep participants safe can see them.
      </p>
      <p>
        <strong>Applicant accounts.</strong> If you create an account to prepare a registration, we
        store your name, email address and a one-way hash of your password (never the password
        itself), your saved draft answers and the documents and payment evidence you choose to save, and failed sign-in counts so we can lock an account after
        repeated failures.
      </p>
      <p>
        <strong>Organiser and staff accounts.</strong> Staff who run the event have accounts with
        their name, email, optional phone and LINE ID, role, and profile details. Staff sign-ins are
        recorded with a time, IP address and browser details.
      </p>
      <p>
        <strong>Audit logs.</strong> We record important actions in the portal (for example,
        who accepted a registration or changed a setting) with the time and the account that did it,
        so we can investigate mistakes and misuse.
      </p>
      <p>
        <strong>Email.</strong> If we send you something (a confirmation, a password reset code, a
        decision on your registration), the message is delivered by our email provider. Messages you
        send to our support addresses are kept in our inbox.
      </p>

      <h2>Why we use it</h2>
      <ul>
        <li>To register teams, check eligibility and verify payment.</li>
        <li>To run the judging, announce results and contact finalists.</li>
        <li>To keep people safe at the on-site final, including emergency contacts and dietary needs.</li>
        <li>To obtain and record guardian consent.</li>
        <li>To keep accounts secure and to investigate abuse.</li>
        <li>To answer questions and send notices about your own registration.</li>
      </ul>
      <p>We do not sell personal data and we do not use it for advertising.</p>

      <h2>Children and parental consent</h2>
      <p>
        Participants are secondary school students, so many are under 20. For students who are
        minors, a parent or guardian is asked to give consent for the team&apos;s participation, and
        again for the on-site final. If you are a parent or guardian and have a question or want to
        withdraw consent, contact us at the addresses below.
      </p>

      <h2 id="cookies">Cookies and similar storage</h2>
      <p>
        We use only the cookies and storage needed to make the site work. We use no analytics,
        advertising or tracking cookies, and no third-party tags.
      </p>
      <ul>
        <li>
          <strong>hs_session</strong>: keeps staff signed in on a device. It holds a random token (we
          store only a hash of it) and lasts up to 180 days, extended while the account is in use.
        </li>
        <li>
          <strong>kh_applicant</strong>: keeps an applicant signed in on a device. It also holds a
          random token and lasts up to 30 days.
        </li>
        <li>
          <strong>Browser storage</strong>: your browser remembers that you closed the cookie banner
          and your light or dark theme choice. These stay on your device and are not sent to us.
        </li>
      </ul>
      <p>
        Both sign-in cookies are strictly necessary, so the banner is a notice, not a choice. You
        can delete them in your browser settings; you will then be signed out.
      </p>

      <h2>Who we share data with</h2>
      <p>
        Registration data is seen only by the organisers and reviewers who need it. We use the
        following service providers to run the site, and they process data on our behalf:
      </p>
      <ul>
        <li>A hosting provider for the website (currently Vercel).</li>
        <li>A managed database provider for stored data (currently TiDB Cloud).</li>
        <li>An email delivery provider (currently Resend), when email is switched on.</li>
      </ul>
      <p>
        These providers may store or process data in other countries. We may also disclose data when
        the law requires it. Team and project names may be shown publicly if the organisers announce
        finalists or winners; see our Terms of Service.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep registration data while the event runs and for as long afterwards as we need to
        handle questions, disputes, certificates and records of the event. Identity documents and
        payment slips are kept only as long as needed to verify eligibility and payment. Ask us if
        you would like your data deleted sooner.
      </p>

      <h2>Security</h2>
      <p>
        Passwords and sign-in tokens are stored as hashes, connections use HTTPS, uploaded files are
        shown only to authorised staff, and repeated failed sign-ins lock an account for a while. No
        system is perfectly secure, so please use a strong, unique password.
      </p>

      <h2>Your rights</h2>
      <p>
        Under the PDPA you may ask to see the personal data we hold about you, to correct it, to have
        it deleted, to restrict or object to how we use it, and to withdraw consent you have given.
        For a student under 20, a parent or guardian may make the request. Write to us using the
        contact details below and we will reply as soon as we reasonably can. You may also complain
        to the Thai personal data protection authority.
      </p>

      <h2>Contact</h2>
      <p>
        For questions about registration or your data, write to{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. For anything else, write to{" "}
        <a href={`mailto:${HELP_EMAIL}`}>{HELP_EMAIL}</a>.
      </p>

      <h2>Changes</h2>
      <p>
        If we change this policy we will update the date at the top. Material changes will be
        announced on the site.
      </p>
    </LegalPage>
  );
}
