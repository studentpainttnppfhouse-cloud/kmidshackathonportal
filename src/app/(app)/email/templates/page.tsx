import type { Metadata } from "next";
import { canEmail } from "@/lib/policy";
import { Card, EmptyState, PageHeader, SectionTitle } from "@/components/ui";
import { loadTemplates } from "@/lib/email/queries";
import { SectionLinks } from "@/components/email/bits";
import { TemplateEditor, TemplateRow } from "@/components/email/template-editor";
import { DeleteTemplateButton } from "@/components/email/thread-controls";
import { requireEmail } from "../_guard";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Email templates" };
export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  await guardPage();
  const viewer = await requireEmail("send");
  const templates = await loadTemplates();
  const admin = canEmail(viewer, "settings");

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Email" title="Templates" subtitle="Saved messages you can drop into a reply or a new message. Everyone with email access can use them." />
      <SectionLinks current="templates" admin={canEmail(viewer, "bulk")} />
      <Card>
        <SectionTitle>Your templates</SectionTitle>
        {templates.length === 0 ? (
          <EmptyState title="No templates yet" hint="Save the answers you give often, such as how to pay or where to find the rules." />
        ) : (
          <ul className="divide-y divide-line-soft">
            {templates.map((t) => (
              <TemplateRow key={t.id} template={{ id: t.id, name: t.name, subject: t.subject, body: t.body }}>
                {t.createdById === viewer.id || admin ? <DeleteTemplateButton id={t.id} /> : null}
              </TemplateRow>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <SectionTitle>New template</SectionTitle>
        <TemplateEditor />
      </Card>
    </div>
  );
}
