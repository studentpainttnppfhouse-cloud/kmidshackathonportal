import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canEmail } from "@/lib/policy";
import { Avatar, Banner, Card, SectionTitle } from "@/components/ui";
import { formatBytes } from "@/lib/attachments";
import { formatDateTime } from "@/lib/dates";
import { assignableStaff, loadTemplates, loadThread, shortName } from "@/lib/email/queries";
import { splitQuoted } from "@/lib/email/sanitize";
import { MailboxChip, SectionLinks, StatusChip, ThreadStatusChip } from "@/components/email/bits";
import { LiveStatusPill } from "@/components/email/live";
import { Composer } from "@/components/email/composer";
import { AssignControl, MarkRead, NoteForm, StatusControl } from "@/components/email/thread-controls";
import { requireEmail } from "../_guard";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Conversation" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ threadId: string }>; searchParams: Promise<{ draft?: string }> };

function Body({ text }: { text: string }) {
  const { body, quoted } = splitQuoted(text);
  return (
    <div>
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{body || "(No text)"}</p>
      {quoted ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-muted">Show quoted text</summary>
          <p className="mt-1 whitespace-pre-wrap break-words border-l-2 border-edge pl-3 text-xs text-muted">{quoted}</p>
        </details>
      ) : null}
    </div>
  );
}

export default async function ThreadPage({ params, searchParams }: Props) {
  await guardPage();
  const viewer = await requireEmail("view");
  const { threadId } = await params;
  const { draft: draftParam } = await searchParams;
  const data = await loadThread(viewer.id, threadId.slice(0, 40));
  if (!data) notFound();
  const { thread, messages, notes, team, draft } = data;

  const canReply = canEmail(viewer, "reply");
  const canSend = canEmail(viewer, "send");
  const [staff, templates] = await Promise.all([assignableStaff(), loadTemplates()]);

  // A draft chosen from the Drafts tab, or the latest one of mine on this conversation.
  let openDraft = draft;
  if (draftParam) {
    const chosen = await db.emailMessage.findFirst({
      where: { id: draftParam.slice(0, 40), threadId: thread.id, status: "draft", sentById: viewer.id },
      select: { id: true, bodyMarkdown: true },
    });
    if (chosen) openDraft = chosen;
  }

  // Messages and notes in one timeline, oldest first.
  const timeline = [
    ...messages.map((m) => ({ kind: "message" as const, at: m.at.getTime(), m })),
    ...notes.map((n) => ({ kind: "note" as const, at: n.at.getTime(), n })),
  ].sort((a, b) => a.at - b.at);

  const latestReply = {
    at: thread.lastStaffReplyAt?.toISOString() ?? null,
    byId: thread.lastStaffReplyById,
    byName: thread.lastStaffReplyBy ? shortName(thread.lastStaffReplyBy) : null,
  };

  return (
    <div className="space-y-6">
      <MarkRead threadId={thread.id} lastMessageAt={thread.lastMessageAt.toISOString()} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/email" className="hs-btn hs-btn-ghost">Back to inbox</Link>
        <LiveStatusPill />
      </div>
      <SectionLinks current="workspace" admin={canEmail(viewer, "bulk")} />

      <header className="space-y-2">
        <h1 className="hs-h1 break-words">{thread.subject || "(no subject)"}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <MailboxChip mailbox={thread.mailbox} />
          <ThreadStatusChip status={thread.status} />
          <span className="text-muted">
            {thread.participantName ? `${thread.participantName} ` : ""}
            {thread.participantName ? `<${thread.participantEmail}>` : thread.participantEmail}
          </span>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-4">
          {timeline.map((item) =>
            item.kind === "message" ? (
              <Card key={item.m.id} className={item.m.direction === "in" ? "" : "border-pink-200 bg-tint"}>
                <article aria-label={item.m.direction === "in" ? "Message received" : "Message sent"}>
                  <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold">
                        {item.m.direction === "in" ? (item.m.fromName || item.m.from) : item.m.sentBy ? shortName(item.m.sentBy) : "Automated message"}
                        {item.m.direction === "in" && item.m.fromName ? <span className="ml-1 font-normal text-muted">&lt;{item.m.from}&gt;</span> : null}
                      </p>
                      <p className="break-words text-xs text-muted">
                        From {item.m.from} to {item.m.to.join(", ") || "nobody"}
                        {item.m.cc.length ? `, copy to ${item.m.cc.join(", ")}` : ""}
                      </p>
                      {item.m.direction === "out" ? (
                        <p className="text-xs text-muted">{item.m.sentBy ? `Sent by ${item.m.sentBy.name}` : "Sent by the portal"}</p>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-end gap-1 text-xs text-muted">
                      <time dateTime={item.m.at.toISOString()}>{formatDateTime(item.m.at)}</time>
                      {item.m.direction === "out" ? <StatusChip status={item.m.status} /> : <span className="hs-pill bg-neutral-soft text-neutral-strong">Received</span>}
                    </div>
                  </header>
                  <Body text={item.m.text} />
                  {item.m.error && item.m.direction === "out" ? <p className="mt-2 text-xs text-danger-strong">{item.m.error}</p> : null}
                  {item.m.attachments.length ? (
                    <ul className="mt-3 flex flex-wrap gap-2" aria-label="Attachments">
                      {item.m.attachments.map((a) => (
                        <li key={a.id}>
                          <a href={`/api/attachments/${a.id}`} className="hs-chip" download>
                            {a.name} <span className="text-muted">({formatBytes(a.size)})</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </article>
              </Card>
            ) : (
              <div key={item.n.id} className="rounded-2xl border-2 border-dashed border-warn-edge bg-warn-soft p-4 text-sm text-warn-strong">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide">Internal note, not sent</p>
                <p className="whitespace-pre-wrap break-words">{item.n.body}</p>
                <p className="mt-2 text-xs">
                  {item.n.author ? item.n.author.name : "Someone"}, <time dateTime={item.n.at.toISOString()}>{formatDateTime(item.n.at)}</time>
                </p>
              </div>
            ),
          )}

          {canReply && canSend ? (
            <Card>
              <SectionTitle>Reply</SectionTitle>
              {thread.kind === "broadcast" ? <Banner>This person got a bulk email. Your reply goes to them alone.</Banner> : null}
              <div className="mt-3">
                <Composer
                  mode="reply"
                  meId={viewer.id}
                  threadId={thread.id}
                  participant={{ name: thread.participantName, email: thread.participantEmail, teamName: team?.teamName, teamCode: team?.teamCode }}
                  templates={templates.map((t) => ({ id: t.id, name: t.name, subject: t.subject, body: t.body }))}
                  draft={openDraft ? { id: openDraft.id, subject: "", body: openDraft.bodyMarkdown ?? "", to: [] } : null}
                  latestReply={latestReply}
                />
              </div>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-4" aria-label="Conversation details">
          <Card>
            <div className="space-y-5">
              <StatusControl threadId={thread.id} status={thread.status} />
              <AssignControl threadId={thread.id} assigneeId={thread.assigneeId} meId={viewer.id} staff={staff.map((s) => ({ id: s.id, name: s.name }))} />
            </div>
          </Card>
          <Card>
            <h2 className="hs-h3 mb-2">Person</h2>
            <div className="space-y-1 text-sm">
              <p className="font-semibold">{thread.participantName || "Name not known"}</p>
              <p className="break-all text-muted">{thread.participantEmail}</p>
              {team ? (
                <p>
                  Team{" "}
                  <Link className="font-semibold text-brand-deep underline" href={`/forms/${team.workflow.formId}/teams/${team.id}`}>
                    {team.teamCode} {team.teamName}
                  </Link>
                </p>
              ) : (
                <p className="text-muted">Not linked to a team.</p>
              )}
              {thread.assignee ? (
                <p className="flex items-center gap-2 pt-1">
                  <Avatar name={thread.assignee.name} nickname={thread.assignee.nickname} url={thread.assignee.avatarUrl} size={24} />
                  <span>{shortName(thread.assignee)} has this</span>
                </p>
              ) : null}
            </div>
          </Card>
          <Card>
            <NoteForm threadId={thread.id} />
          </Card>
        </aside>
      </div>
    </div>
  );
}
