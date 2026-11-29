import type { Metadata } from "next";
import Link from "next/link";
import { canEmail } from "@/lib/policy";
import { Avatar, Banner, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { loadInbox, loadMessageList, tabCounts, type InboxRow, type MessageRow } from "@/lib/email/queries";
import { PAGE_SIZE, inboxHref, parseInboxParams, relativeTime, type InboxParams } from "@/lib/email/view";
import { ClipIcon, EmailTabs, MailboxChip, SectionLinks, StatusChip, ThreadStatusChip } from "@/components/email/bits";
import { LiveStatusPill } from "@/components/email/live";
import { DeleteDraftButton } from "@/components/email/thread-controls";
import { requireEmail } from "./_guard";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Email" };
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;

function FilterLink({ params, patch, children, active }: { params: InboxParams; patch: Partial<InboxParams>; children: React.ReactNode; active: boolean }) {
  return (
    <Link href={inboxHref(params, patch)} aria-current={active ? "true" : undefined} aria-pressed={active} className="hs-chip-toggle">
      {children}
    </Link>
  );
}

function Pager({ params, total }: { params: InboxParams; total: number }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages <= 1) return null;
  return (
    <nav className="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Pages">
      {params.page > 1 ? <Link className="hs-btn hs-btn-secondary" href={inboxHref(params, { page: params.page - 1 })}>Newer</Link> : <span />}
      <span className="text-muted">Page {params.page} of {pages}</span>
      {params.page < pages ? <Link className="hs-btn hs-btn-secondary" href={inboxHref(params, { page: params.page + 1 })}>Older</Link> : <span />}
    </nav>
  );
}

function InboxList({ rows }: { rows: InboxRow[] }) {
  return (
    <ul className="divide-y divide-line-soft">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/email/${r.id}`} className={`flex items-start gap-3 px-1 py-3 hover:bg-tint ${r.unread ? "font-semibold" : ""}`}>
            <span className="mt-2 inline-flex w-3 shrink-0 justify-center" aria-label={r.unread ? "Unread" : undefined}>
              {r.unread ? <span className="h-2.5 w-2.5 rounded-full bg-brand" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="truncate">{r.participantName ? `${r.participantName} ` : ""}<span className={r.participantName ? "font-normal text-muted" : ""}>{r.participantName ? `<${r.participantEmail}>` : r.participantEmail}</span></span>
                {r.teamCode ? <span className="hs-pill bg-tint text-brand-deep font-mono">{r.teamCode}</span> : null}
                <MailboxChip mailbox={r.mailbox} />
                {r.status === "resolved" ? <ThreadStatusChip status={r.status} /> : null}
              </span>
              <span className="mt-0.5 block truncate">{r.subject || "(no subject)"}</span>
              <span className="block truncate text-sm font-normal text-muted">{r.snippet}</span>
              {r.repliedBy ? <span className="mt-0.5 block text-xs font-normal text-muted">Replied by {r.repliedBy.nickname || r.repliedBy.name}</span> : null}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1.5 text-xs font-normal text-muted">
              <time dateTime={r.lastMessageAt.toISOString()} title={formatDateTime(r.lastMessageAt)} suppressHydrationWarning>
                {relativeTime(r.lastMessageAt)}
              </time>
              <span className="flex items-center gap-2">
                {r.hasAttachment ? <ClipIcon /> : null}
                {r.assignee ? <Avatar name={r.assignee.name} nickname={r.assignee.nickname} url={r.assignee.avatarUrl} size={24} /> : <span className="text-faint">Unassigned</span>}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function MessageTable({ rows, drafts }: { rows: MessageRow[]; drafts: boolean }) {
  return (
    <ul className="divide-y divide-line-soft">
      {rows.map((m) => {
        const href = m.threadId ? `/email/${m.threadId}${drafts ? `?draft=${m.id}` : ""}` : drafts ? `/email/compose?draft=${m.id}` : null;
        const body = (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{m.subject || "(no subject)"}</span>
              <span className="block truncate text-sm text-muted">To {m.to.join(", ") || "nobody yet"}</span>
              <span className="block truncate text-sm text-muted">{m.snippet}</span>
              {m.error && !drafts ? <span className="mt-0.5 block truncate text-xs text-danger-strong">{m.error}</span> : null}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1.5 text-xs text-muted">
              {drafts ? null : <StatusChip status={m.status} />}
              <span>{m.automated ? "Automated" : m.sentBy ? `Sent by ${m.sentBy.nickname || m.sentBy.name}` : ""}</span>
              <time dateTime={m.at.toISOString()} suppressHydrationWarning>{formatDateTime(m.at)}</time>
            </span>
          </>
        );
        return (
          <li key={m.id} className="flex items-start gap-3 py-3">
            {href ? <Link href={href} className="flex min-w-0 flex-1 items-start gap-3 hover:bg-tint">{body}</Link> : <div className="flex min-w-0 flex-1 items-start gap-3">{body}</div>}
            {drafts ? <DeleteDraftButton id={m.id} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

export default async function EmailWorkspacePage({ searchParams }: { searchParams: SP }) {
  await guardPage();
  const viewer = await requireEmail("view");
  const params = parseInboxParams(await searchParams);
  const admin = canEmail(viewer, "bulk");
  const counts = await tabCounts(viewer.id);

  const inbox = params.tab === "inbox" ? await loadInbox(viewer.id, params) : null;
  const list = params.tab !== "inbox" ? await loadMessageList(viewer.id, params) : null;
  const total = inbox?.total ?? list?.total ?? 0;

  const tabs = [
    { key: "inbox", href: inboxHref(params, { tab: "inbox", status: "open", q: "" }), label: "Inbox", badge: counts.unread },
    { key: "sent", href: inboxHref(params, { tab: "sent", q: "" }), label: "Sent" },
    { key: "drafts", href: inboxHref(params, { tab: "drafts", q: "" }), label: "Drafts", badge: counts.drafts },
    { key: "failed", href: inboxHref(params, { tab: "failed", q: "" }), label: "Failed", badge: counts.failed },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Help and support"
        title="Email"
        subtitle="Read and answer mail sent to help@ and support@, and write to participants."
        action={
          <>
            <LiveStatusPill />
            <Link href="/email/compose" className="hs-btn hs-btn-primary">New message</Link>
          </>
        }
      />
      <SectionLinks current="workspace" admin={admin} />
      <Card>
        <div className="space-y-4">
          <EmailTabs current={params.tab} items={tabs} />

          <form action="/email" method="get" className="flex flex-wrap gap-2" role="search">
            {params.tab !== "inbox" ? <input type="hidden" name="tab" value={params.tab} /> : null}
            {params.tab === "inbox" && params.mailbox !== "all" ? <input type="hidden" name="mailbox" value={params.mailbox} /> : null}
            {params.tab === "inbox" && params.status !== "open" ? <input type="hidden" name="status" value={params.status} /> : null}
            {params.tab === "inbox" && params.assign !== "all" ? <input type="hidden" name="assign" value={params.assign} /> : null}
            <label className="sr-only" htmlFor="email-q">Search email</label>
            <input id="email-q" name="q" type="search" defaultValue={params.q} maxLength={100} placeholder="Search subject, person or message" className="hs-input min-w-[14rem] flex-1" />
            <button type="submit" className="hs-btn hs-btn-secondary">Search</button>
            {params.q ? <Link className="hs-btn hs-btn-ghost" href={inboxHref(params, { q: "" })}>Clear</Link> : null}
          </form>

          {params.tab === "inbox" ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Mailbox">
                <span className="text-muted">Mailbox</span>
                {(["all", "support", "help"] as const).map((v) => (
                  <FilterLink key={v} params={params} patch={{ mailbox: v }} active={params.mailbox === v}>{v === "all" ? "All" : `${v}@`}</FilterLink>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Status">
                <span className="text-muted">Status</span>
                {(["open", "resolved", "all"] as const).map((v) => (
                  <FilterLink key={v} params={params} patch={{ status: v }} active={params.status === v}>{v === "all" ? "All" : v === "open" ? "Open" : "Resolved"}</FilterLink>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Assignee">
                <span className="text-muted">Who</span>
                <FilterLink params={params} patch={{ assign: "all" }} active={params.assign === "all"}>Everyone</FilterLink>
                <FilterLink params={params} patch={{ assign: "me" }} active={params.assign === "me"}>Assigned to me</FilterLink>
                <FilterLink params={params} patch={{ assign: "none" }} active={params.assign === "none"}>Unassigned</FilterLink>
              </div>
            </div>
          ) : null}

          {params.tab === "failed" && total > 0 ? (
            <Banner tone="warn">These messages did not reach the person. Open the conversation to try again by writing a new reply.</Banner>
          ) : null}

          {inbox ? (
            inbox.rows.length ? (
              <InboxList rows={inbox.rows} />
            ) : (
              <EmptyState title={params.q ? "No conversations match" : "Nothing here"} hint={params.q ? "Try a different word or clear the filters." : "New mail to help@ and support@ shows up here."} />
            )
          ) : list ? (
            list.rows.length ? (
              <MessageTable rows={list.rows} drafts={params.tab === "drafts"} />
            ) : (
              <EmptyState title={params.tab === "drafts" ? "No drafts" : params.tab === "failed" ? "Nothing has failed" : "Nothing sent yet"} hint={params.q ? "Try a different word." : undefined} />
            )
          ) : null}

          <Pager params={params} total={total} />
        </div>
      </Card>
    </div>
  );
}
