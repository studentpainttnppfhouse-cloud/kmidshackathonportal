import Link from "next/link";
import type { CSSProperties } from "react";
import "./competition-public.css";
import { fontVars } from "@/components/site/hero-fonts";

export const LEGAL_UPDATED = "10 December 2026";

/** Privacy and Terms share the poster frame of the auth pages, with a wider card of prose. */
export function LegalPage({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="cp-shell cp-auth cp-legal" style={fontVars as CSSProperties}>
      <div className="cp-grain" aria-hidden="true" />
      <header className="cp-head">
        <Link href="/" className="cp-logo" aria-label="KMIDS HACK 2027 home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/hack-logo-white.png" alt="" width={477} height={200} />
        </Link>
        <p className="cp-theme">{subtitle}</p>
        <h1 className="cp-auth-title">{title}</h1>
      </header>
      <article className="cp-card hs-card mx-auto w-full max-w-[46rem] p-6 sm:p-8">
        <p className="cp-updated">Last updated: {LEGAL_UPDATED}</p>
        {children}
      </article>
      <div className="cp-foot cp-auth-foot">
        <Link href="/">Home</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </div>
    </main>
  );
}
