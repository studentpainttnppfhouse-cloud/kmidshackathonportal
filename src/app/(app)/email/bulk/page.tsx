import type { Metadata } from "next";
import { Banner, Card, EmptyState, PageHeader, SectionTitle } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { loadCampaigns, loadTemplates, loadWorkflowOptions } from "@/lib/email/queries";
import { SectionLinks } from "@/components/email/bits";
import { LiveStatusPill } from "@/components/email/live";
import { BulkBuilder } from "@/components/email/bulk-builder";
import { CancelCampaignButton } from "@/components/email/thread-controls";
import { requireEmail } from "../_guard";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Bulk email" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { draft: "Draft", queued: "Queued", sending: "Sending", done: "Done", cancelled: "Cancelled" };

export default async function BulkEmailPage() {
  await guardPage();
  await requireEmail("bulk");
  const [workflows, templates, campaigns] = await Promise.all([loadWorkflowOptions(), loadTemplates(), loadCampaigns()]);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Email" title="Bulk email" subtitle="Send one message to a group of teams. Each person gets a private copy." action={<LiveStatusPill />} />
      <SectionLinks current="bulk" admin />
      <Banner tone="warn">Check the count before you send. Nobody sees anyone else&apos;s address, and every email has an unsubscribe link.</Banner>
      <Card>
        <BulkBuilder workflows={workflows} templates={templates.map((t) => ({ id: t.id, name: t.name, subject: t.subject, body: t.body }))} />
      </Card>

      <Card>
        <SectionTitle>Campaigns</SectionTitle>
        {campaigns.length === 0 ? (
          <EmptyState title="No campaigns yet" hint="Bulk emails you send show up here with their progress." />
        ) : (
          <ul className="divide-y divide-line-soft">
            {campaigns.map((c) => {
              const done = c.sentCount + c.failedCount;
              const pct = c.recipientCount ? Math.min(100, Math.round((done / c.recipientCount) * 100)) : 0;
              const active = c.status === "queued" || c.status === "sending" || c.status === "draft";
              return (
                <li key={c.id} className="space-y-2 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{c.subject}</p>
                      <p className="text-xs text-muted">
                        {STATUS[c.status] ?? c.status}, started {formatDateTime(c.createdAt)} by {c.author?.name ?? "someone"}
                      </p>
                    </div>
                    {active ? <CancelCampaignButton id={c.id} /> : null}
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-tint"
                    role="progressbar"
                    aria-label={`Progress for ${c.subject}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                  >
                    <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-xs text-muted">
                    {c.sentCount} of {c.recipientCount} sent{c.failedCount ? `, ${c.failedCount} failed` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
