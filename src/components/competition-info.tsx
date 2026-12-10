"use client";

import { useEffect, useId, useRef, useState } from "react";
import "./competition-info.css";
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
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isRules = doc.title === "Rules & Information" || doc.pageHref?.endsWith("/rules");
  useEffect(() => {
    if (!open) return;
    const node = dialog.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    node?.showModal();
    return () => {
      document.body.style.overflow = overflow;
      node?.close();
    };
  }, [open]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "cp-info-button hs-btn hs-btn-secondary"}
        aria-haspopup="dialog"
      >
        {label ?? doc.title}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className={isRules ? "cp-info cp-info-rules" : "cp-info"}
        onClose={() => setOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      >
        {open && (
          <div className="cp-info-body">
            <header>
              <h2 id={titleId}>{doc.title}</h2>
              <button type="button" onClick={() => dialog.current?.close()} aria-label="Close">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M5 5L19 19M5 19L19 5" strokeLinecap="round" />
                </svg>
              </button>
            </header>
            <div className="cp-info-scroll" tabIndex={0} role="region" aria-labelledby={titleId}>
              {doc.content ? (
                <div className="hs-prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(isRules ? doc.content.replace(/^Rules & Information\s*\n/i, "") : doc.content, { breaks: false }) }} />
              ) : (
                <p>The full text is published as a link.</p>
              )}
            </div>
            <footer>
              {doc.url && <a href={doc.url} target="_blank" rel="noreferrer noopener">Open the published document ↗</a>}
              {doc.pageHref && <a href={doc.pageHref} target="_blank" rel="noreferrer noopener">Open as a page ↗</a>}
              <button type="button" onClick={() => dialog.current?.close()}>Close</button>
            </footer>
          </div>
        )}
      </dialog>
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
