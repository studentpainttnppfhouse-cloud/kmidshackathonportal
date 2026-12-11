import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DEFAULT_CONTENT, SUPPORT_EMAIL, visibleSections, type SectionOf } from "@/lib/site/content";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/competition/community";
import { safeHref } from "@/lib/url";
import { loadPublished } from "@/lib/site/server";
import { SiteNav } from "@/components/site/site-nav";
import { About, Faq, How, Judging, buildNavLinks, homeSections } from "@/components/site/site-view";
import { fontVars } from "@/components/site/hero-fonts";
import { INFO_TABS, isInfoSlug } from "@/components/site/info/tabs";
import "@/components/site/site.css";
import "@/components/site/info.css";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return INFO_TABS.map((t) => ({ tab: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ tab: string }> }): Promise<Metadata> {
  const { tab } = await params;
  const found = INFO_TABS.find((t) => t.slug === tab);
  if (!found) return {};
  return { title: `${found.label} | Information`, robots: { index: true, follow: true } };
}

export default async function InfoPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!isInfoSlug(tab)) notFound();

  const content = (await loadPublished()) ?? DEFAULT_CONTENT;
  const sections = visibleSections(content);
  const rulesUrl = content.meta.rulesUrl ? (safeHref(content.meta.rulesUrl) ?? "/rules") : "/rules";

  const navLinks = buildNavLinks(homeSections(content), "/");
  const current = INFO_TABS.find((t) => t.slug === tab);
  const index = INFO_TABS.findIndex((t) => t.slug === tab);
  const prev = index > 0 ? INFO_TABS[index - 1] : null;
  const next = index < INFO_TABS.length - 1 ? INFO_TABS[index + 1] : null;

  let body: React.ReactNode = null;
  if (tab === "about") {
    const s = sections.find((x): x is SectionOf<"about"> => x.type === "about");
    if (s) body = <About s={s} rulesUrl={rulesUrl} />;
  } else if (tab === "how") {
    const s = sections.find((x): x is SectionOf<"how"> => x.type === "how");
    if (s) body = <How s={s} />;
  } else if (tab === "judging") {
    const s = sections.find((x): x is SectionOf<"judging"> => x.type === "judging");
    if (s) body = <Judging s={s} />;
  } else {
    const s = sections.find((x): x is SectionOf<"faq"> => x.type === "faq");
    if (s) body = <Faq s={s} />;
  }

  return (
    <>
      <div className="kh-site kh-info" id="top" style={fontVars as CSSProperties}>
        <a className="kh-skip" href="#kh-main">
          Skip to content
        </a>
        <SiteNav links={navLinks} registerHref="/applications" floating={false} />
        <main id="kh-main" className="kh-info-main">
          <header className="kh-info-head">
            <div className="kh-wrap">
              <Link className="kh-info-back" href="/">
                <span aria-hidden="true">&larr;</span> Back to home
              </Link>
              <p className="kh-info-eyebrow">Information</p>
              <h1 className="kh-info-title">{current?.label}</h1>
              <nav className="kh-info-tabs" aria-label="Information pages">
                <ul>
                  {INFO_TABS.map((t) => (
                    <li key={t.slug}>
                      <Link href={`/info/${t.slug}`} aria-current={t.slug === tab ? "page" : undefined}>
                        {t.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          </header>
          <div className="kh-info-body">
            {body ?? (
              <div className="kh-wrap">
                <p className="kh-info-empty">This page has no content yet. Please check back soon.</p>
              </div>
            )}
          </div>
          <nav className="kh-info-pager" aria-label="More information pages">
            <div className="kh-wrap">
              {prev ? (
                <Link className="kh-info-card kh-info-prev" href={`/info/${prev.slug}`} rel="prev">
                  <span>Previous</span>
                  <strong>{prev.label}</strong>
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link className="kh-info-card kh-info-next" href={`/info/${next.slug}`} rel="next">
                  <span>Next</span>
                  <strong>{next.label}</strong>
                </Link>
              ) : (
                <span />
              )}
            </div>
            <div className="kh-wrap kh-info-home">
              <Link className="kh-pill" href="/">
                Back to home
              </Link>
              <p className="kh-info-contact">
                Questions? Follow and message us on Instagram{" "}
                <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
                  @{INSTAGRAM_HANDLE}
                </a>{" "}
                or email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
              </p>
            </div>
          </nav>
        </main>
      </div>
    </>
  );
}
