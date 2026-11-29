import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { canEmail } from "@/lib/policy";
import { Banner, Card, PageHeader } from "@/components/ui";
import { addressList, loadTeamOptions, loadTemplates } from "@/lib/email/queries";
import { parseRecipientText } from "@/lib/email/view";
import { SectionLinks } from "@/components/email/bits";
import { Composer } from "@/components/email/composer";
import { requireEmail } from "../_guard";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "New message" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ draft?: string; to?: string; team?: string }> };

export default async function ComposePage({ searchParams }: Props) {
  await guardPage();
  const viewer = await requireEmail("send");
  const sp = await searchParams;
  const [teams, templates] = await Promise.all([loadTeamOptions(), loadTemplates()]);

  let draft: { id: string; subject: string; body: string; to: string[] } | null = null;
  if (sp.draft) {
    const row = await db.emailMessage.findFirst({
      where: { id: sp.draft.slice(0, 40), status: "draft", direction: "out", sentById: viewer.id, threadId: null },
    });
    if (row) draft = { id: row.id, subject: row.subject === "(no subject)" ? "" : row.subject, body: row.bodyMarkdown ?? "", to: addressList(row.toAddresses) };
  }
  if (!draft && sp.to) {
    draft = { id: "", subject: "", body: "", to: parseRecipientText(sp.to.slice(0, 2000)).valid.slice(0, 20) };
  }
  const presetTeam = sp.team && teams.some((t) => t.id === sp.team) ? sp.team : "";

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Email" title="New message" subtitle="Start a conversation with one person, a few people, or a team." />
      <SectionLinks current="compose" admin={canEmail(viewer, "bulk")} />
      <Banner>
        Replies come back to the inbox here. For many people at once, an admin can use <Link className="underline" href="/email/bulk">bulk email</Link>.
      </Banner>
      <Card>
        <Composer
          mode="new"
          meId={viewer.id}
          templates={templates.map((t) => ({ id: t.id, name: t.name, subject: t.subject, body: t.body }))}
          draft={draft}
          teams={teams}
          presetTeamId={presetTeam}
        />
      </Card>
    </div>
  );
}
