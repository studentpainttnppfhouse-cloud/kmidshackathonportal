"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { renderMarkdown } from "@/lib/markdown";

/**
 * Rules, privacy notice and refund policy as pop-ups. The text is the
 * organizers' own Markdown from the settings; `renderMarkdown` escapes every
 * character before it adds a tag, so it is safe to inject.
 */

export type InfoDoc = {
  title: string;
  /** Markdown shown in the pop-up. May be empty when only a link is set. */
  content: string;
  /** An outside link, opened in a new tab. */
  url: string;
  /** The same text as its own page, or null when there is no such page. */
  pageHref: string | null;
};

export type InfoDocs = { rules: InfoDoc | null; privacy: InfoDoc | null; refund: InfoDoc | null };

export function InfoButton({ doc, label, className }: { doc: InfoDoc; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "hs-btn hs-btn-secondary px-3 py-1.5 text-xs"}
        aria-haspopup="dialog"
      >
        {label ?? doc.title}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={doc.title} size="lg">
        {doc.content ? (
          <div
            className="hs-prose hs-prose-compact max-h-[60vh] overflow-y-auto pr-1"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.content, { breaks: false }) }}
          />
        ) : (
          <p className="text-sm text-muted">The full text is published as a link.</p>
        )}
        {doc.url || doc.pageHref ? (
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {doc.url ? (
              <a href={doc.url} target="_blank" rel="noreferrer noopener" className="font-semibold text-brand-deep">
                Open the published document ↗
              </a>
            ) : null}
            {doc.pageHref ? (
              <a href={doc.pageHref} target="_blank" rel="noreferrer noopener" className="font-semibold text-brand-deep">
                Open as a page ↗
              </a>
            ) : null}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end">
          <button type="button" className="hs-btn hs-btn-primary" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      </Modal>
    </>
  );
}

/** A row of the buttons that apply. Renders nothing when none do. */
export function InfoButtons({
  info,
  show = ["rules", "privacy"],
}: {
  info: InfoDocs | null | undefined;
  show?: Array<keyof InfoDocs>;
}) {
  if (!info) return null;
  const labels: Record<keyof InfoDocs, string> = {
    rules: "Read the Rules & Information",
    privacy: "Privacy notice",
    refund: "Refund and withdrawal policy",
  };
  const docs = show.filter((key) => info[key]);
  if (docs.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {docs.map((key) => (
        <InfoButton key={key} doc={info[key]!} label={labels[key]} />
      ))}
    </div>
  );
}
