import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_CONTENT } from "@/lib/site/content";
import { loadPublished } from "@/lib/site/server";
import { SiteNav } from "@/components/site/site-nav";
import { buildNavLinks, homeSections } from "@/components/site/site-view";
import { fontVars } from "@/components/site/hero-fonts";
import { KmidsGate } from "@/components/kmids-gate";
import "@/components/site/site.css";
import "@/components/site/info.css";

export const metadata: Metadata = { title: "Internal track check · KMIDS Hackathon 2027" };
export const dynamic = "force-dynamic";

/**
 * The gate in front of the internal track. Two questions, one at a time, with
 * the disqualification warning in the middle of the screen. Yes + Yes goes on
 * to the applicant portal; a No goes to external registration. The portal asks
 * again before an internal application starts, and the server checks it.
 */
export default async function InternalCheckPage() {
  const content = (await loadPublished()) ?? DEFAULT_CONTENT;
  const navLinks = buildNavLinks(homeSections(content), "/");
  return (
    <div className="kh-site kh-info" id="top" style={fontVars as CSSProperties}>
      <a className="kh-skip" href="#kh-main">
        Skip to content
      </a>
      <SiteNav links={navLinks} registerHref="/applications" floating={false} />
      <main id="kh-main" className="kh-info-main">
        <header className="kh-info-head">
          <div className="kh-wrap">
            <Link className="kh-info-back" href="/#tracks">
              <span aria-hidden="true">&larr;</span> Back to registration
            </Link>
            <p className="kh-info-eyebrow">Internal track</p>
            <h1 className="kh-info-title">Before you register</h1>
            <p className="kh-gate-lead">
              The internal track is free and only for teams made entirely of KMIDS students. Answer two quick questions
              to check which track is right for your team.
            </p>
          </div>
        </header>
        <div className="kh-wrap kh-gate-body">
          <KmidsGate mode="page" />
        </div>
      </main>
    </div>
  );
}
