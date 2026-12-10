import type { CSSProperties, ReactNode } from "react";
import "./competition-public.css";
import { fontVars } from "@/components/site/hero-fonts";
import { renderMarkdown } from "@/lib/markdown";
import type { CompetitionSettings, Track } from "@/lib/competition/schema";
import type { InfoDocs } from "@/components/competition-info";

/**
 * The branded frame every public competition page sits in: navy poster
 * backdrop with grain, the HACK logo header, and a cream card. It only
 * re-themes the shared tokens, so form fields and behaviour are untouched.
 */
export function PublicShell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="cp-shell" style={fontVars as CSSProperties}>
      <div className="cp-grain" aria-hidden="true" />
      <header className="cp-head">
        <a href="/" className="cp-logo" aria-label="KMIDS HACK 2027 home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/hack-logo-white.png" alt="" width={477} height={200} />
        </a>
        <p className="cp-title" aria-hidden="true">
          <span>KMIDS</span> <span className="cp-pink">HACK</span> <span className="cp-year">2027</span>
        </p>
        <p className="cp-theme">MedTech &amp; Digital Health</p>
      </header>
      <div className="cp-card hs-card mx-auto max-w-2xl p-5 sm:p-8">{children}</div>
      <p className="cp-foot">
        {footer}
        KMIDS Hackathon 2027
      </p>
    </main>
  );
}

export function Markdown({ source, className = "" }: { source: string; className?: string }) {
  return (
    <div
      className={`hs-prose hs-prose-compact ${className}`}
      // renderMarkdown escapes every character before it adds a tag.
      dangerouslySetInnerHTML={{ __html: renderMarkdown(source, { breaks: false }) }}
    />
  );
}

/** Round 1 prompt and rubric links. Rules and privacy are pop-ups, see `buildInfoDocs`. */
export function EventLinks({ settings }: { settings: CompetitionSettings }) {
  const links = [
    { href: settings.promptUrl, label: "Round 1 prompt" },
    { href: settings.rubricUrl, label: "Judging percentages" },
  ].filter((l) => l.href);
  if (links.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {links.map((l) => (
        <li key={l.label}>
          <a href={l.href} target="_blank" rel="noreferrer noopener" className="hs-btn hs-btn-secondary px-3 py-1.5 text-xs">
            {l.label} ↗
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * What the Rules, Privacy and Refund pop-ups show. A pop-up is null (so its
 * button is hidden) when the organizers set neither text nor a link.
 */
export function buildInfoDocs(formId: string, settings: CompetitionSettings, track: Track): InfoDocs {
  const rules =
    settings.rulesContent || settings.rulesUrl
      ? {
          title: "Rules & Information",
          content: settings.rulesContent,
          url: settings.rulesUrl,
          pageHref: settings.rulesContent ? `/f/${formId}/rules` : null,
        }
      : null;
  const privacy =
    settings.privacyContent || settings.privacyUrl
      ? {
          title: "Privacy notice",
          content: settings.privacyContent,
          url: settings.privacyUrl,
          pageHref: settings.privacyContent ? `/f/${formId}/privacy` : null,
        }
      : null;
  const refund =
    track === "external" && settings.refundPolicy
      ? { title: "Refund and withdrawal policy", content: settings.refundPolicy, url: "", pageHref: null }
      : null;
  return { rules, privacy, refund };
}

/** A rules or privacy page, with a way back to the form. */
export function InfoPage({
  formId,
  eyebrow,
  title,
  content,
  url,
}: {
  formId: string;
  eyebrow: string;
  title: string;
  content: string;
  url: string;
}) {
  return (
    <PublicShell>
      <a href={`/f/${formId}`} className="text-sm font-semibold text-brand-deep">
        ← Back to the form
      </a>
      <p className="hs-eyebrow mt-5">{eyebrow}</p>
      <h1 className="mt-1 text-2xl font-bold text-ink">{title}</h1>
      {content ? <Markdown source={content} className="mt-5" /> : null}
      {url ? (
        <p className="mt-5 text-sm">
          <a href={url} target="_blank" rel="noreferrer noopener" className="font-semibold text-brand-deep">
            Open the published document ↗
          </a>
        </p>
      ) : null}
    </PublicShell>
  );
}

export function reviewerAccessText(settings: CompetitionSettings): string | null {
  if (settings.reviewerAccess === "anyone_with_link") {
    return 'Organizer access method: set the folder to "Anyone with the link: Viewer", then test it while signed out.';
  }
  if (settings.reviewerAccess === "reviewer_account" && settings.reviewerEmail) {
    return `Organizer access method: share Viewer access with ${settings.reviewerEmail}.`;
  }
  return null;
}
