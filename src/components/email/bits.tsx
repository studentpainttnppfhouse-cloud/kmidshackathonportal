import Link from "next/link";
import { DELIVERY_LABEL, DELIVERY_TONE, TONE_CLASS } from "@/lib/email/view";

/** Small shared pieces for the Email pages. No client code, so server pages can use them. */

export function StatusChip({ status }: { status: string }) {
  const tone = DELIVERY_TONE[status] ?? "neutral";
  return <span className={`hs-pill ${TONE_CLASS[tone]}`}>{DELIVERY_LABEL[status] ?? status}</span>;
}

export function MailboxChip({ mailbox }: { mailbox: string }) {
  return (
    <span className={`hs-pill ${mailbox === "help" ? "bg-violet-soft text-violet-strong" : "bg-teal-soft text-teal-strong"}`}>
      {mailbox === "help" ? "help@" : "support@"}
    </span>
  );
}

export function ThreadStatusChip({ status }: { status: string }) {
  return (
    <span className={`hs-pill ${status === "resolved" ? "bg-neutral-soft text-neutral-strong" : "bg-info-soft text-info-strong"}`}>
      {status === "resolved" ? "Resolved" : "Open"}
    </span>
  );
}

export function ClipIcon({ className = "" }: { className?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-label="Has attachment" role="img">
      <path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7L10 17.4a1.7 1.7 0 0 1-2.4-2.4L15 7.6" />
    </svg>
  );
}

export function EmailTabs({
  current,
  items,
}: {
  current: string;
  items: { key: string; href: string; label: string; badge?: number }[];
}) {
  return (
    <nav aria-label="Email sections" className="flex flex-wrap gap-2">
      {items.map((item) => {
        const active = item.key === current;
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`hs-btn ${active ? "hs-btn-primary" : "hs-btn-secondary"}`}
          >
            {item.label}
            {item.badge ? <span className="hs-nav-count">{item.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function SectionLinks({ current, admin }: { current: string; admin: boolean }) {
  const items = [
    { key: "workspace", href: "/email", label: "Inbox" },
    { key: "compose", href: "/email/compose", label: "New message" },
    { key: "templates", href: "/email/templates", label: "Templates" },
    ...(admin
      ? [
          { key: "bulk", href: "/email/bulk", label: "Bulk email" },
          { key: "settings", href: "/email/settings", label: "Settings" },
        ]
      : []),
  ];
  return <EmailTabs current={current} items={items} />;
}
