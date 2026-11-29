import type { Metadata } from "next";
import { Banner, Card, PageHeader, SectionTitle } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { loadSettingsStatus } from "@/lib/email/queries";
import { relativeTime } from "@/lib/email/view";
import { SectionLinks } from "@/components/email/bits";
import { LiveStatusPill } from "@/components/email/live";
import { TestEmailForm } from "@/components/email/template-editor";
import { requireEmail } from "../_guard";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Email settings" };
export const dynamic = "force-dynamic";

function Row({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <span className="text-sm">{label}</span>
      <span className="flex items-center gap-2 text-sm">
        {detail ? <span className="text-muted">{detail}</span> : null}
        <span className={`hs-pill ${ok ? "bg-ok-soft text-ok-strong" : "bg-warn-soft text-warn-strong"}`}>{ok ? "Set" : "Missing"}</span>
      </span>
    </li>
  );
}

function When({ at }: { at: Date | null }) {
  return at ? <>{formatDateTime(at)} ({relativeTime(at)})</> : <>Never</>;
}

export default async function EmailSettingsPage() {
  await guardPage();
  await requireEmail("settings");
  const s = await loadSettingsStatus();
  const ready = s.env.resendKey && s.env.webhookSecret && s.env.inboundSecret;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Email" title="Email settings" subtitle="A read-only check of how email is connected. Secret values are never shown." action={<LiveStatusPill />} />
      <SectionLinks current="settings" admin />
      <Banner tone={ready ? "ok" : "warn"}>
        {ready ? "Sending and receiving look set up." : "Something is missing. Ask the owner to add the missing values in the hosting settings, then redeploy."}
      </Banner>

      <Card>
        <SectionTitle>Connections</SectionTitle>
        <ul className="divide-y divide-line-soft">
          <Row label="Resend API key (sending)" ok={s.env.resendKey} />
          <Row label="Resend webhook secret (delivery status)" ok={s.env.webhookSecret} detail={`Last event: ${s.lastResendAt ? relativeTime(s.lastResendAt) : "never"}`} />
          <Row label="Inbound secret (mail from the Cloudflare Worker)" ok={s.env.inboundSecret} detail={`Last mail: ${s.lastInboundAt ? relativeTime(s.lastInboundAt) : "never"}`} />
          <Row label="Dispatch secret (queue runner)" ok={s.env.dispatchSecret} />
        </ul>
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Last delivery event from Resend</dt><dd><When at={s.lastResendAt} />{s.lastResendType ? `, ${s.lastResendType}` : ""}</dd></div>
          <div><dt className="text-muted">Last inbound mail</dt><dd><When at={s.lastInboundAt} /></dd></div>
        </dl>
      </Card>

      <Card>
        <SectionTitle>Queue</SectionTitle>
        <dl className="grid gap-3 text-sm sm:grid-cols-4">
          <div><dt className="text-muted">Waiting to send</dt><dd className="text-2xl font-semibold">{s.queued}</dd></div>
          <div><dt className="text-muted">Sending now</dt><dd className="text-2xl font-semibold">{s.sending}</dd></div>
          <div><dt className="text-muted">Failed or bounced</dt><dd className="text-2xl font-semibold">{s.failed}</dd></div>
          <div><dt className="text-muted">Blocked addresses</dt><dd className="text-2xl font-semibold">{s.suppressed}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-muted">If the waiting number does not go down, the queue runner is not being called. Check the dispatch secret and the scheduler.</p>
      </Card>

      <Card>
        <SectionTitle>Sender addresses in use</SectionTitle>
        <ul className="space-y-1 text-sm">
          <li><b>Staff conversations and bulk email:</b> {s.senders.support}</li>
          <li><b>Automated messages (password reset, team links):</b> {s.senders.automated}</li>
          <li><b>Inbound only:</b> help@kmidshackportal.com and support@kmidshackportal.com</li>
        </ul>
      </Card>

      <Card>
        <SectionTitle>Send a test email</SectionTitle>
        <p className="mb-3 text-sm text-muted">
          This sends one real email through Resend. Use it to check that sending works, then reply to it to check that replies reach the inbox.
          Send it only to an organizer&apos;s own address.
        </p>
        <TestEmailForm />
      </Card>

      <Card>
        <SectionTitle>Help</SectionTitle>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Design, permissions and setup steps are in <code>docs/EMAIL.md</code> in the code repository.</li>
          <li>The Cloudflare Worker that receives mail is in <code>workers/email-inbound</code>.</li>
        </ul>
      </Card>
    </div>
  );
}
